<?php

namespace App\Http\Controllers;

use App\Models\Cliente;
use App\Models\Factura;
use App\Models\Zona;
use App\Services\DividaInicial;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;
use Inertia\Inertia;
use Maatwebsite\Excel\Concerns\FromArray;
use Maatwebsite\Excel\Concerns\ShouldAutoSize;
use Maatwebsite\Excel\Concerns\WithHeadings;
use Maatwebsite\Excel\Facades\Excel;

/**
 * Dívida que os clientes já tinham antes de entrarem no sistema: um a um na
 * ficha do cliente, ou em lote a partir de uma folha Excel/CSV (com
 * pré-visualização antes de gravar).
 */
class DividaInicialController extends Controller
{
    private const MAX_LINHAS = 5000;

    public function __construct(private DividaInicial $dividas) {}

    /**
     * Registo rápido, no estilo da Cobrança: todos os clientes numa tabela,
     * com o valor escrito na própria linha e um só "Gravar" no fim. A
     * pesquisa e os filtros são feitos no navegador, para que os valores
     * escritos não se percam ao mudar de filtro.
     */
    public function index()
    {
        $dividas = Factura::where('tipo', DividaInicial::TIPO)->where('estado', '!=', 'anulada')
            ->withCount('pagamentos')->get(['id', 'cliente_id', 'numero_factura', 'tipo', 'total_pagar', 'estado'])->keyBy('cliente_id');

        $clientes = Cliente::with('zona:id,nome')->orderBy('numero_cliente')
            ->get(['id', 'numero_cliente', 'nome', 'telefone', 'bairro', 'zona_id', 'estado'])
            ->map(function (Cliente $cliente) use ($dividas) {
                $divida = $dividas->get($cliente->id);

                return [
                    'id' => $cliente->id,
                    'numero_cliente' => $cliente->numero_cliente,
                    'nome' => $cliente->nome,
                    'telefone' => $cliente->telefone,
                    'zona_id' => $cliente->zona_id,
                    'zona' => $cliente->zona?->nome ?? $cliente->bairro,
                    'estado' => $cliente->estado,
                    'divida' => $divida ? (float) $divida->total_pagar : null,
                    'factura' => $divida?->numero_factura,
                    'bloqueada' => $divida !== null && ($divida->estado !== 'pendente' || $divida->pagamentos_count > 0),
                ];
            })->values();

        return Inertia::render('Clientes/DividasIniciais', [
            'clientes' => $clientes,
            'zonas' => Zona::orderBy('nome')->get(['id', 'nome']),
        ]);
    }

    /** Ficha do cliente: criar, corrigir ou remover (0) a dívida inicial. */
    public function definir(Request $request, Cliente $cliente)
    {
        $data = $request->validate(['divida_inicial' => 'required|numeric|min:0|max:99999999']);

        $resultado = $this->dividas->definir($cliente, (float) $data['divida_inicial'], $request->user()->id);

        return back()->with('status', match ($resultado) {
            'criada' => 'Dívida inicial registada. Já conta no saldo do cliente e pode ser paga na Caixa.',
            'actualizada' => 'Dívida inicial corrigida.',
            'anulada' => 'Dívida inicial removida.',
            default => 'Nada a alterar na dívida inicial.',
        });
    }

    /** Folha Excel com todos os clientes, para preencher só a coluna da dívida. */
    public function modelo()
    {
        $linhas = Cliente::orderBy('numero_cliente')->get(['id', 'numero_cliente', 'nome', 'bairro'])
            ->map(function (Cliente $cliente) {
                $actual = DividaInicial::doCliente($cliente);

                return [$cliente->numero_cliente, $cliente->nome, $cliente->bairro, $actual ? (float) $actual->total_pagar : null];
            })->all();

        $folha = new class($linhas) implements FromArray, ShouldAutoSize, WithHeadings
        {
            public function __construct(private array $linhas) {}

            public function array(): array
            {
                return $this->linhas;
            }

            public function headings(): array
            {
                return ['Número do cliente', 'Nome', 'Bairro', 'Dívida (MT)'];
            }
        };

        return Excel::download($folha, 'dividas-iniciais.xlsx');
    }

    /** Lê a folha e mostra o que seria gravado, sem gravar nada. */
    public function previsualizar(Request $request)
    {
        $request->validate(['ficheiro' => 'required|file|max:5120|mimes:xlsx,xls,csv,txt']);

        $folhas = Excel::toArray(null, $request->file('ficheiro'));
        $linhas = $this->extrairLinhas($folhas[0] ?? []);

        return response()->json($this->analisar($linhas));
    }

    /** Grava as linhas válidas confirmadas na pré-visualização. */
    public function importar(Request $request)
    {
        $data = $request->validate([
            'linhas' => 'required|array|min:1|max:'.self::MAX_LINHAS,
            'linhas.*.numero_cliente' => 'required|string|max:30',
            'linhas.*.valor' => 'required|numeric|min:0|max:99999999',
        ]);

        // Volta a validar tudo no servidor: a pré-visualização pode ter ficado desactualizada.
        $analise = $this->analisar(collect($data['linhas'])->map(fn ($l, $i) => [
            'linha' => $i + 1, 'numero_cliente' => $l['numero_cliente'], 'valor' => (string) $l['valor'],
        ])->all());

        $contagem = ['criada' => 0, 'actualizada' => 0, 'anulada' => 0, 'sem_alteracao' => 0];
        DB::transaction(function () use ($analise, $request, &$contagem) {
            foreach ($analise['linhas'] as $linha) {
                if ($linha['estado'] === 'erro') {
                    continue;
                }
                $cliente = Cliente::findOrFail($linha['cliente_id']);
                $contagem[$this->dividas->definir($cliente, (float) $linha['valor'], $request->user()->id)]++;
            }
        });

        $partes = array_filter([
            $contagem['criada'] ? "{$contagem['criada']} dívida(s) registada(s)" : null,
            $contagem['actualizada'] ? "{$contagem['actualizada']} corrigida(s)" : null,
            $contagem['anulada'] ? "{$contagem['anulada']} removida(s)" : null,
            $analise['erros'] ? "{$analise['erros']} linha(s) ignorada(s) por erro" : null,
        ]);

        return back()
            ->with('status', $partes ? 'Importação concluída: '.implode(', ', $partes).'.' : 'Nada a importar: os valores já estavam registados.');
    }

    /**
     * Encontra as colunas do número do cliente e da dívida pelo cabeçalho;
     * sem cabeçalho reconhecível, usa a 1.ª coluna e a última com números.
     *
     * @return array<int, array{linha: int, numero_cliente: string, valor: string}>
     */
    private function extrairLinhas(array $folha): array
    {
        $folha = array_values(array_filter($folha, fn ($l) => collect($l)->filter(fn ($c) => trim((string) $c) !== '')->isNotEmpty()));
        if (! $folha) {
            throw ValidationException::withMessages(['ficheiro' => 'A folha está vazia.']);
        }

        $normalizar = fn ($t) => mb_strtolower(trim(preg_replace('/\s+/', ' ', (string) $t)));
        $cabecalho = array_map($normalizar, $folha[0]);
        $colNumero = $this->coluna($cabecalho, ['número do cliente', 'numero do cliente', 'nº cliente', 'n.º cliente', 'numero', 'número', 'cliente', 'código', 'codigo', 'ref']);
        $colValor = $this->coluna($cabecalho, ['dívida', 'divida', 'valor', 'saldo', 'montante', 'mt']);
        $temCabecalho = $colNumero !== null || $colValor !== null;

        if (! $temCabecalho) {
            $colNumero = 0;
            $colValor = count($folha[0]) - 1;
        }
        if ($colNumero === null || $colValor === null || $colNumero === $colValor) {
            throw ValidationException::withMessages(['ficheiro' => 'Não encontrei as colunas "Número do cliente" e "Dívida". Use o modelo descarregado.']);
        }

        $dados = $temCabecalho ? array_slice($folha, 1) : $folha;
        if (count($dados) > self::MAX_LINHAS) {
            throw ValidationException::withMessages(['ficheiro' => 'A folha tem mais de '.self::MAX_LINHAS.' linhas.']);
        }

        return collect($dados)->map(fn ($l, $i) => [
            'linha' => $i + ($temCabecalho ? 2 : 1),
            'numero_cliente' => trim((string) ($l[$colNumero] ?? '')),
            'valor' => trim((string) ($l[$colValor] ?? '')),
        ])->filter(fn ($l) => $l['numero_cliente'] !== '' || $l['valor'] !== '')->values()->all();
    }

    private function coluna(array $cabecalho, array $nomes): ?int
    {
        foreach ($nomes as $nome) {
            foreach ($cabecalho as $i => $titulo) {
                if ($titulo === $nome || str_starts_with($titulo, $nome.' ') || str_starts_with($titulo, $nome.'(')) {
                    return $i;
                }
            }
        }

        return null;
    }

    /**
     * Valida cada linha contra os clientes e as dívidas iniciais existentes.
     * Linhas com a dívida vazia são ignoradas (o modelo traz todos os clientes).
     */
    private function analisar(array $linhas): array
    {
        $clientes = Cliente::get(['id', 'numero_cliente', 'nome'])->keyBy(fn ($c) => $this->chaveCliente($c->numero_cliente));
        $existentes = Factura::where('tipo', DividaInicial::TIPO)->where('estado', '!=', 'anulada')->withCount('pagamentos')
            ->get(['id', 'cliente_id', 'tipo', 'total_pagar', 'estado'])->keyBy('cliente_id');
        $vistos = [];

        $resultado = collect($linhas)->map(function ($l) use ($clientes, $existentes, &$vistos) {
            $base = ['linha' => $l['linha'], 'numero_cliente' => $l['numero_cliente'], 'cliente_id' => null, 'nome' => null, 'valor' => null, 'anterior' => null];
            if ($l['valor'] === '') {
                return null;
            }
            $cliente = $clientes->get($this->chaveCliente($l['numero_cliente']));
            if (! $cliente) {
                return [...$base, 'estado' => 'erro', 'mensagem' => 'Cliente não encontrado.'];
            }
            $base = [...$base, 'numero_cliente' => $cliente->numero_cliente, 'cliente_id' => $cliente->id, 'nome' => $cliente->nome];
            $valor = $this->valor($l['valor']);
            if ($valor === null || $valor < 0) {
                return [...$base, 'estado' => 'erro', 'mensagem' => "Valor inválido: \"{$l['valor']}\"."];
            }
            if (isset($vistos[$cliente->id])) {
                return [...$base, 'valor' => $valor, 'estado' => 'erro', 'mensagem' => "Cliente repetido (já está na linha {$vistos[$cliente->id]})."];
            }
            $vistos[$cliente->id] = $l['linha'];
            $actual = $existentes->get($cliente->id);
            $anterior = $actual ? (float) $actual->total_pagar : null;
            $base = [...$base, 'valor' => $valor, 'anterior' => $anterior];

            if ($actual && ($actual->estado !== 'pendente' || $actual->pagamentos_count > 0) && abs($anterior - $valor) >= 0.005) {
                return [...$base, 'estado' => 'erro', 'mensagem' => 'Já tem dívida inicial com pagamentos; não pode ser alterada.'];
            }

            return [...$base, 'estado' => match (true) {
                $anterior === null && $valor <= 0 => 'igual',
                $anterior === null => 'nova',
                abs($anterior - $valor) < 0.005 => 'igual',
                $valor <= 0 => 'remover',
                default => 'corrigir',
            }, 'mensagem' => null];
        })->filter()->values();

        $validas = $resultado->whereIn('estado', ['nova', 'corrigir', 'remover']);

        return [
            'linhas' => $resultado->all(),
            'novas' => $resultado->where('estado', 'nova')->count(),
            'corrigidas' => $resultado->where('estado', 'corrigir')->count(),
            'removidas' => $resultado->where('estado', 'remover')->count(),
            'iguais' => $resultado->where('estado', 'igual')->count(),
            'erros' => $resultado->where('estado', 'erro')->count(),
            'total' => round((float) $resultado->whereIn('estado', ['nova', 'corrigir', 'igual'])->sum('valor'), 2),
            'aplicaveis' => $validas->count(),
        ];
    }

    /** "CLI-0007", "cli 7", "7" e "0007" são o mesmo cliente. */
    private function chaveCliente(string $numero): string
    {
        $numero = strtoupper(preg_replace('/\s+/', '', $numero));
        if (preg_match('/^(?:CLI-?)?0*(\d+)$/', $numero, $m)) {
            return 'CLI-'.(int) $m[1];
        }

        return $numero;
    }

    /** Aceita 1250.5, "1 250,50", "1.250,50", "1,250.50" e "1250 MT". */
    private function valor(string $texto): ?float
    {
        $t = preg_replace('/[^\d,.\-]/u', '', str_ireplace('mt', '', $texto));
        if ($t === '' || $t === '-') {
            return null;
        }
        $ultimaVirgula = strrpos($t, ',');
        $ultimoPonto = strrpos($t, '.');
        if ($ultimaVirgula !== false && ($ultimoPonto === false || $ultimaVirgula > $ultimoPonto)) {
            // Vírgula decimal (formato português): os pontos são milhares.
            $t = str_replace(['.', ','], ['', '.'], $t);
        } elseif ($ultimaVirgula !== false || substr_count($t, '.') > 1 || preg_match('/\.\d{3}$/', $t)) {
            // "1,250.50", "1.250.000" ou "1.250": vírgulas/pontos de milhares.
            $t = $ultimaVirgula !== false ? str_replace(',', '', $t) : str_replace('.', '', $t);
        }

        return is_numeric($t) ? round((float) $t, 2) : null;
    }
}
