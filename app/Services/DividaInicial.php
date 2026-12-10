<?php

namespace App\Services;

use App\Models\Cliente;
use App\Models\Factura;
use App\Support\Facturacao;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/**
 * Dívida que o cliente já tinha antes de entrar no sistema. Fica numa factura
 * própria (tipo saldo_inicial, sem leitura): conta no saldo em aberto, pode
 * ser paga na Caixa e aparece como "Dívida anterior" na factura seguinte,
 * mas não conta como facturação do mês (ver Factura::valorProprio()).
 *
 * Um cliente tem no máximo uma; enquanto não tiver pagamentos pode ser
 * corrigida, e com valor 0 é anulada.
 */
class DividaInicial
{
    public const TIPO = 'saldo_inicial';

    /** A factura de dívida inicial em vigor (não anulada) do cliente, se existir. */
    public static function doCliente(Cliente $cliente): ?Factura
    {
        return $cliente->facturas()->where('tipo', self::TIPO)->where('estado', '!=', 'anulada')->latest('id')->first();
    }

    /**
     * Cria, corrige ou anula (valor 0) a dívida inicial do cliente.
     *
     * @return 'criada'|'actualizada'|'anulada'|'sem_alteracao'
     */
    public function definir(Cliente $cliente, float $valor, int $userId): string
    {
        $valor = round($valor, 2);
        if ($valor < 0) {
            throw ValidationException::withMessages(['divida_inicial' => 'O valor da dívida não pode ser negativo.']);
        }

        return DB::transaction(function () use ($cliente, $valor, $userId) {
            $cliente = Cliente::lockForUpdate()->findOrFail($cliente->id);
            $actual = Factura::where('cliente_id', $cliente->id)->where('tipo', self::TIPO)
                ->where('estado', '!=', 'anulada')->lockForUpdate()->latest('id')->first();

            if ($actual) {
                if ($actual->estado !== 'pendente' || $actual->pagamentos()->exists()) {
                    throw ValidationException::withMessages([
                        'divida_inicial' => "A dívida inicial de {$cliente->nome} já tem pagamentos e não pode ser alterada.",
                    ]);
                }
                if (abs((float) $actual->total_pagar - $valor) < 0.005) {
                    return 'sem_alteracao';
                }
                if ($valor <= 0) {
                    $actual->update([
                        'estado' => 'anulada',
                        'motivo_anulacao' => 'Dívida inicial removida.',
                        'anulada_por' => $userId,
                        'anulada_em' => now(),
                    ]);

                    return 'anulada';
                }
                $actual->update(['saldo_inicial' => $valor, 'total_pagar' => $valor]);

                return 'actualizada';
            }

            if ($valor <= 0) {
                return 'sem_alteracao';
            }

            // Fica no mês anterior ao actual (a dívida é de antes) e vence como
            // uma factura normal, para o cliente ter o prazo habitual.
            $referencia = now()->startOfMonth()->subMonth();
            Factura::create([
                'numero_factura' => Facturacao::proximoNumero($referencia->year, $referencia->month),
                'cliente_id' => $cliente->id,
                'leitura_id' => null,
                'tipo' => self::TIPO,
                'mes' => $referencia->month,
                'ano' => $referencia->year,
                'data_vencimento' => Facturacao::dataVencimentoPadrao(),
                'valor_consumo' => 0,
                'divida_anterior' => 0,
                'divida_anterior_incluida' => false,
                'multa' => 0,
                'multa_anterior' => 0,
                'saldo_inicial' => $valor,
                'total_pagar' => $valor,
                'estado' => 'pendente',
                'gerada_por' => $userId,
            ]);

            return 'criada';
        });
    }
}
