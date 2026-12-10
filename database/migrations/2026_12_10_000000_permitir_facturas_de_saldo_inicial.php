<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * Tipos de factura aceites pela base de dados. O CHECK original só tinha
 * consumo e ligacao — faltava consumo_estimado (usado pelas leituras
 * estimadas) e passa a existir saldo_inicial (dívida anterior à entrada do
 * cliente no sistema).
 */
return new class extends Migration
{
    private const TIPOS = ['consumo', 'ligacao', 'consumo_estimado', 'saldo_inicial'];

    public function up(): void
    {
        $this->aplicar(self::TIPOS);
    }

    public function down(): void
    {
        // Não se volta ao CHECK antigo: podem existir facturas destes tipos.
    }

    private function aplicar(array $tipos): void
    {
        $lista = implode(', ', array_map(fn ($t) => "'{$t}'", $tipos));

        match (DB::getDriverName()) {
            'pgsql' => (function () use ($lista) {
                DB::statement('ALTER TABLE facturas DROP CONSTRAINT IF EXISTS facturas_tipo_check');
                DB::statement("ALTER TABLE facturas ADD CONSTRAINT facturas_tipo_check CHECK (tipo IN ({$lista}))");
            })(),
            'mysql', 'mariadb' => DB::statement("ALTER TABLE facturas MODIFY tipo ENUM({$lista}) NOT NULL DEFAULT 'consumo'"),
            // SQLite: o enum é um CHECK na coluna; trocar por string reconstrói a tabela sem ele.
            default => Schema::table('facturas', fn (Blueprint $table) => $table->string('tipo', 30)->default('consumo')->change()),
        };
    }
};
