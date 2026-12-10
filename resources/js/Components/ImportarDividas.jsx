import { router } from "@inertiajs/react";
import { Download, FileSpreadsheet } from "lucide-react";
import { useState } from "react";
import InputError from "@/Components/InputError";
import Modal from "@/Components/Modal";
import PrimaryButton from "@/Components/PrimaryButton";
import SecondaryButton from "@/Components/SecondaryButton";
import StatusBadge from "@/Components/StatusBadge";
import { formatMoney } from "@/lib/utils";

const estados = {
    nova: ["Nova", "cyan"],
    corrigir: ["Corrigir", "amber"],
    remover: ["Remover", "slate"],
    igual: ["Já registada", "slate"],
    erro: ["Erro", "rose"],
};

/**
 * Importa a dívida anterior ao sistema a partir de uma folha Excel/CSV:
 * descarregar o modelo → preencher a coluna "Dívida" → pré-visualizar → confirmar.
 * Nada é gravado antes de confirmar.
 */
export default function ImportarDividas({ show, onClose }) {
    const [ficheiro, setFicheiro] = useState(null);
    const [analise, setAnalise] = useState(null);
    const [erro, setErro] = useState(null);
    const [aLer, setALer] = useState(false);
    const [aGravar, setAGravar] = useState(false);

    const fechar = () => {
        setFicheiro(null);
        setAnalise(null);
        setErro(null);
        onClose();
    };

    const previsualizar = async (event) => {
        event.preventDefault();
        if (!ficheiro) return;
        setALer(true);
        setErro(null);
        try {
            const dados = new FormData();
            dados.append("ficheiro", ficheiro);
            const resposta = await fetch("/clientes/dividas-iniciais/previsualizar", {
                method: "POST",
                headers: {
                    Accept: "application/json",
                    "X-Requested-With": "XMLHttpRequest",
                    "X-CSRF-TOKEN": document.querySelector('meta[name="csrf-token"]')?.content ?? "",
                },
                credentials: "same-origin",
                body: dados,
            });
            const resultado = await resposta.json();
            if (!resposta.ok) throw new Error(resultado.errors ? Object.values(resultado.errors).flat()[0] : resultado.message);
            setAnalise(resultado);
        } catch (e) {
            setErro(e.message || "Não foi possível ler a folha.");
        } finally {
            setALer(false);
        }
    };

    const confirmar = () => {
        const linhas = analise.linhas
            .filter((l) => ["nova", "corrigir", "remover"].includes(l.estado))
            .map((l) => ({ numero_cliente: l.numero_cliente, valor: l.valor }));
        router.post("/clientes/dividas-iniciais", { linhas }, {
            preserveScroll: true,
            onStart: () => setAGravar(true),
            onFinish: () => setAGravar(false),
            onSuccess: fechar,
            onError: (erros) => setErro(Object.values(erros)[0]),
        });
    };

    const ordenadas = analise ? [...analise.linhas].sort((a, b) => (a.estado === "erro" ? 0 : 1) - (b.estado === "erro" ? 0 : 1)) : [];

    return (
        <Modal show={show} onClose={fechar} title="Importar dívidas iniciais" description="Dívida que os clientes já tinham antes de entrarem no sistema" maxWidth="2xl">
            {!analise ? (
                <form onSubmit={previsualizar} className="flex flex-col gap-5">
                    <ol className="flex flex-col gap-3 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                        <li>
                            <strong className="text-ink dark:text-[#F2F5FB]">1. Descarregue o modelo</strong> — uma folha Excel com todos os clientes.
                            <a href="/clientes/dividas-iniciais/modelo" className="mt-1.5 flex min-h-[40px] items-center gap-2 font-semibold text-cyan-700 hover:text-cyan-800 dark:text-cyan-400">
                                <Download className="h-4 w-4" aria-hidden="true" /> dividas-iniciais.xlsx
                            </a>
                        </li>
                        <li><strong className="text-ink dark:text-[#F2F5FB]">2. Preencha a coluna "Dívida (MT)"</strong> só nos clientes que devem. Deixe vazio os que não devem.</li>
                        <li><strong className="text-ink dark:text-[#F2F5FB]">3. Envie a folha</strong> e confira antes de gravar. Também aceita CSV com o número do cliente e o valor.</li>
                    </ol>
                    <label className="flex min-h-[64px] cursor-pointer items-center gap-3 rounded-xl border border-dashed border-slate-300 px-4 text-sm hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-white/[0.04]">
                        <FileSpreadsheet className="h-5 w-5 shrink-0 text-slate-500" aria-hidden="true" />
                        <span className="min-w-0 truncate font-semibold text-ink dark:text-[#F2F5FB]">{ficheiro ? ficheiro.name : "Escolher ficheiro .xlsx ou .csv"}</span>
                        <input type="file" accept=".xlsx,.xls,.csv" className="sr-only" onChange={(e) => { setFicheiro(e.target.files?.[0] ?? null); setErro(null); }} />
                    </label>
                    <InputError message={erro} />
                    <div className="flex justify-end gap-2">
                        <SecondaryButton type="button" onClick={fechar}>Cancelar</SecondaryButton>
                        <PrimaryButton disabled={!ficheiro || aLer}>{aLer ? "A ler…" : "Pré-visualizar"}</PrimaryButton>
                    </div>
                </form>
            ) : (
                <div className="flex flex-col gap-4">
                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                        {[
                            ["Novas", analise.novas],
                            ["A corrigir", analise.corrigidas + analise.removidas],
                            ["Já registadas", analise.iguais],
                            ["Com erro", analise.erros],
                        ].map(([rotulo, n]) => (
                            <div key={rotulo} className="rounded-xl border border-[#E8ECF4] px-3 py-2.5 dark:border-slate-800">
                                <p className="text-xs text-slate-500 dark:text-slate-400">{rotulo}</p>
                                <p className="text-xl font-bold tabular-nums text-ink dark:text-[#F2F5FB]">{n}</p>
                            </div>
                        ))}
                    </div>
                    <p className="text-sm text-slate-600 dark:text-slate-300">
                        Dívida inicial total depois de gravar: <strong className="tabular-nums text-ink dark:text-[#F2F5FB]">{formatMoney(analise.total)}</strong>
                        {analise.erros > 0 && " · as linhas com erro são ignoradas."}
                    </p>
                    <div className="max-h-[45dvh] overflow-auto rounded-xl border border-[#E8ECF4] dark:border-slate-800">
                        <table className="w-full text-left text-sm">
                            <thead className="sticky top-0 bg-slate-50 text-xs text-slate-500 dark:bg-slate-900 dark:text-slate-400">
                                <tr><th className="px-3 py-2">Linha</th><th className="px-3 py-2">Cliente</th><th className="px-3 py-2 text-right">Dívida</th><th className="px-3 py-2">Estado</th></tr>
                            </thead>
                            <tbody className="divide-y divide-[#EEF1F7] dark:divide-slate-800">
                                {ordenadas.map((l) => {
                                    const [rotulo, tom] = estados[l.estado];
                                    return (
                                        <tr key={`${l.linha}-${l.numero_cliente}`}>
                                            <td className="px-3 py-2 tabular-nums text-slate-500">{l.linha}</td>
                                            <td className="px-3 py-2"><span className="font-semibold text-ink dark:text-[#F2F5FB]">{l.nome ?? "—"}</span> <span className="text-slate-500">{l.numero_cliente}</span></td>
                                            <td className="whitespace-nowrap px-3 py-2 text-right tabular-nums">
                                                {l.anterior != null && l.estado !== "igual" && <span className="text-slate-400 line-through">{formatMoney(l.anterior)} </span>}
                                                {l.valor != null ? formatMoney(l.valor) : "—"}
                                            </td>
                                            <td className="px-3 py-2"><StatusBadge tone={tom}>{rotulo}</StatusBadge>{l.mensagem && <span className="ml-2 text-xs text-rose-700 dark:text-rose-300">{l.mensagem}</span>}</td>
                                        </tr>
                                    );
                                })}
                                {ordenadas.length === 0 && <tr><td colSpan={4} className="px-3 py-6 text-center text-slate-500">A folha não tem nenhuma dívida preenchida.</td></tr>}
                            </tbody>
                        </table>
                    </div>
                    <InputError message={erro} />
                    <div className="flex justify-end gap-2">
                        <SecondaryButton type="button" onClick={() => setAnalise(null)}>Escolher outro ficheiro</SecondaryButton>
                        <PrimaryButton type="button" onClick={confirmar} disabled={analise.aplicaveis === 0 || aGravar}>
                            {aGravar ? "A gravar…" : `Gravar ${analise.aplicaveis} ${analise.aplicaveis === 1 ? "dívida" : "dívidas"}`}
                        </PrimaryButton>
                    </div>
                </div>
            )}
        </Modal>
    );
}
