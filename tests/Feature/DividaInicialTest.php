<?php

namespace Tests\Feature;

use App\Models\Cliente;
use App\Models\Factura;
use App\Models\Leitura;
use App\Models\Tarifa;
use App\Models\User;
use App\Support\Facturacao;
use Database\Seeders\RoleSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Tests\TestCase;

/**
 * Dívida que o cliente já tinha antes de entrar no sistema: fica numa factura
 * saldo_inicial, conta no saldo em aberto e passa para a factura seguinte
 * como dívida anterior, sem contar como facturação do mês.
 */
class DividaInicialTest extends TestCase
{
    use RefreshDatabase;

    private User $admin;

    private Tarifa $tarifa;

    protected function setUp(): void
    {
        parent::setUp();

        $this->seed(RoleSeeder::class);
        $this->admin = User::factory()->create();
        $this->admin->assignRole('administrador');
        $this->tarifa = Tarifa::create(['nome' => 'Doméstica', 'preco_m3' => 70, 'taxa_minima' => 350, 'consumo_minimo_m3' => 5]);
    }

    private function cliente(string $numero = 'CLI-0001'): Cliente
    {
        return Cliente::create([
            'numero_cliente' => $numero, 'nome' => 'Cliente '.$numero, 'tarifa_id' => $this->tarifa->id,
            'estado' => 'ativo', 'leitura_inicial' => 100,
        ]);
    }

    private function definir(Cliente $cliente, $valor)
    {
        return $this->actingAs($this->admin)->put("/clientes/{$cliente->numero_cliente}/divida-inicial", ['divida_inicial' => $valor]);
    }

    public function test_registar_na_ficha_cria_factura_que_conta_no_saldo_mas_nao_na_facturacao(): void
    {
        $cliente = $this->cliente();

        $this->definir($cliente, 1500)->assertSessionHasNoErrors();

        $factura = Factura::where('cliente_id', $cliente->id)->sole();
        $this->assertSame('saldo_inicial', $factura->tipo);
        $this->assertSame('pendente', $factura->estado);
        $this->assertNull($factura->leitura_id);
        $this->assertEquals(1500, $factura->total_pagar);
        $this->assertEquals(1500, $factura->saldo_inicial);
        $this->assertEquals(1500, $cliente->fresh()->saldoEmAberto());
        $this->assertSame(0.0, $factura->valorProprio());
    }

    public function test_corrigir_e_remover_com_zero(): void
    {
        $cliente = $this->cliente();
        $this->definir($cliente, 1500);

        $this->definir($cliente, 900)->assertSessionHasNoErrors();
        $this->assertEquals(900, Factura::sole()->total_pagar);

        $this->definir($cliente, 0)->assertSessionHasNoErrors();
        $this->assertSame('anulada', Factura::sole()->estado);
        $this->assertEquals(0, $cliente->fresh()->saldoEmAberto());
    }

    public function test_depois_de_um_pagamento_ja_nao_pode_ser_alterada(): void
    {
        $cliente = $this->cliente();
        $this->definir($cliente, 1500);
        $factura = Factura::sole();

        $this->actingAs($this->admin)->post('/pagamentos', [
            'factura_id' => $factura->id, 'valor_pago' => 500, 'metodo_pagamento' => 'dinheiro',
        ])->assertSessionHasNoErrors();
        $this->assertEquals(1000, $cliente->fresh()->saldoEmAberto());

        $this->definir($cliente, 2000)->assertSessionHasErrors('divida_inicial');
        $this->assertEquals(1500, $factura->fresh()->total_pagar);
    }

    public function test_a_factura_seguinte_mostra_a_divida_inicial_como_divida_anterior(): void
    {
        $cliente = $this->cliente();
        $this->definir($cliente, 1500);

        $leitura = Leitura::create([
            'numero_leitura' => 'LEI-1', 'cliente_id' => $cliente->id, 'mes' => now()->month, 'ano' => now()->year,
            'leitura_anterior' => 100, 'leitura_actual' => 110, 'confirmado' => true, 'registado_por' => $this->admin->id,
        ]);
        $nova = Facturacao::emitir($leitura, $this->admin->id);

        $this->assertEquals(1500, $nova->divida_anterior);
        $this->assertEquals(700, $nova->total_pagar);
        $this->assertEquals(2200, $cliente->fresh()->saldoEmAberto());
    }

    public function test_ecra_de_dividas_iniciais_lista_os_clientes_so_para_o_administrador(): void
    {
        $comDivida = $this->cliente('CLI-0001');
        $this->cliente('CLI-0002');
        $this->definir($comDivida, 750);

        $this->actingAs($this->admin)->get('/clientes/dividas-iniciais')
            ->assertOk()
            ->assertInertia(fn ($page) => $page
                ->component('Clientes/DividasIniciais')
                ->has('clientes', 2)
                ->where('clientes.0.numero_cliente', 'CLI-0001')
                ->where('clientes.0.divida', 750)
                ->where('clientes.1.divida', null));

        $gestor = User::factory()->create();
        $gestor->assignRole('gestor');
        $this->actingAs($gestor)->get('/clientes/dividas-iniciais')->assertForbidden();
    }

    public function test_so_o_administrador_pode_definir(): void
    {
        $gestor = User::factory()->create();
        $gestor->assignRole('gestor');
        $cliente = $this->cliente();

        $this->actingAs($gestor)->put("/clientes/{$cliente->numero_cliente}/divida-inicial", ['divida_inicial' => 100])->assertForbidden();
        $this->assertSame(0, Factura::count());
    }

    public function test_importacao_pre_visualiza_sem_gravar_e_depois_grava(): void
    {
        $ana = $this->cliente('CLI-0001');
        $rui = $this->cliente('CLI-0002');
        $this->cliente('CLI-0003');

        $csv = "Número do cliente,Nome,Bairro,Dívida (MT)\n"
            ."CLI-0001,Ana,,\"1.250,50\"\n"
            ."2,Rui,,800\n"
            ."CLI-0003,Sem dívida,,\n"
            ."CLI-9999,Não existe,,300\n"
            ."CLI-0001,Repetida,,10\n";
        $ficheiro = UploadedFile::fake()->createWithContent('dividas.csv', $csv);

        $analise = $this->actingAs($this->admin)
            ->post('/clientes/dividas-iniciais/previsualizar', ['ficheiro' => $ficheiro], ['Accept' => 'application/json'])
            ->assertOk()->json();

        $this->assertSame(2, $analise['novas']);
        $this->assertSame(2, $analise['erros']);
        $this->assertEquals(2050.5, $analise['total']);
        $this->assertSame(0, Factura::count());

        $linhas = collect($analise['linhas'])->where('estado', 'nova')
            ->map(fn ($l) => ['numero_cliente' => $l['numero_cliente'], 'valor' => $l['valor']])->values()->all();
        $this->actingAs($this->admin)->post('/clientes/dividas-iniciais', ['linhas' => $linhas])->assertSessionHasNoErrors();

        $this->assertEquals(1250.5, $ana->fresh()->saldoEmAberto());
        $this->assertEquals(800, $rui->fresh()->saldoEmAberto());
        $this->assertSame(2, Factura::where('tipo', 'saldo_inicial')->count());
    }

    public function test_modelo_descarrega_folha_excel(): void
    {
        $this->cliente();

        $this->actingAs($this->admin)->get('/clientes/dividas-iniciais/modelo')
            ->assertOk()->assertDownload('dividas-iniciais.xlsx');
    }
}
