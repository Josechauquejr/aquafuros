import { Head, Link, router } from "@inertiajs/react";
import { ArrowLeft, FileSpreadsheet, Lock, Search } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import AdminLayout from "@/Layouts/AdminLayout";
import AnimatedPanel from "@/Components/AnimatedPanel";
import CabecalhoLista from "@/Components/CabecalhoLista";
import EstadoVazio from "@/Components/EstadoVazio";
import ImportarDividas from "@/Components/ImportarDividas";
import Modal from "@/Components/Modal";
import PrimaryButton from "@/Components/PrimaryButton";
import SecondaryButton from "@/Components/SecondaryButton";
import StatusBadge from "@/Components/StatusBadge";
import { cn, formatMoney } from "@/lib/utils";

/** "1.250,50", "1250.5", "1 250" → número; vazio → null; inválido → NaN. */
function lerValor(texto) {
    const t = String(texto ?? "").replace(/\s|mt/gi, "");
    if (t === "") return null;
    const virgula = t.lastIndexOf(",");
    const ponto = t.lastIndexOf(".");
    let n = t;
    if (virgula > ponto) n = t.replace(/\./g, "").replace(",", ".");
    else if (virgula !== -1 || (t.match(/\./g) ?? []).length > 1 || /\.\d{3}$/.test(t)) n = virgula !== -1 ? t.replace(/,/g, "") : t.replace(/\./g, "");
    const v = Number(n);
    return Number.isFinite(v) && v >= 0 ? Math.round(v * 100) / 100 : NaN;
}

const campo = "min-h-[44px] rounded-[10px] border-[#DDE2EE] bg-white text-sm text-ink dark:border-slate-800 dark:bg-[#1E232D] dark:text-[#F2F5FB]";

/**
 * Registo rápido da dívida inicial, no estilo da Cobrança: escreve-se o valor
 * na linha de cada cliente (Enter salta para o seguinte) e grava-se tudo de
 * uma vez. Os valores escritos ficam guardados ao pesquisar ou mudar de filtro.
 */
export default function DividasIniciais({ clientes, zonas }) {
    const [pesquisa, setPesquisa] = useState("");
    const [zona, setZona] = useState("todas");
    const [filtro, setFiltro] = useState("todos");
    const [valores, setValores] = useState({});
    const [confirmar, setConfirmar] = useState(false);
    const [aGravar, setAGravar] = useState(false);
    const [importar, setImportar] = useState(false);
    const entradas = useRef({});
    const coluna = useRef(null);
    const [barra, setBarra] = useState(null);

    const totais = useMemo(() => {
        const com = clientes.filter((c) => c.divida != null);
        return {
            com: com.length,
            valor: com.reduce((t, c) => t + c.divida, 0),
            sem: clientes.length - com.length,
            bloqueadas: clientes.filter((c) => c.bloqueada).length,
        };
    }, [clientes]);

    // O que mudou em relação ao que está gravado (só valores válidos e diferentes).
    const alteracoes = useMemo(() => clientes.flatMap((c) => {
        if (!(c.id in valores) || c.bloqueada) return [];
        const novo = lerValor(valores[c.id]);
        if (Number.isNaN(novo)) return [];
        const actual = c.divida;
        if (novo === null) return actual != null ? [] : [];
        if (actual == null && novo === 0) return [];
        if (actual != null && Math.abs(actual - novo) < 0.005) return [];
        return [{ cliente: c, valor: novo, tipo: actual == null ? "nova" : novo === 0 ? "remover" : "corrigir" }];
    }), [clientes, valores]);
    const invalidos = clientes.filter((c) => c.id in valores && Number.isNaN(lerValor(valores[c.id]))).length;
    const totalDepois = totais.valor + alteracoes.reduce((t, a) => t + a.valor - (a.cliente.divida ?? 0), 0);

    const haAlteracoes = alteracoes.length > 0;

    // A barra de gravar fica fixa no fundo do ecrã, alinhada com a coluna de
    // conteúdo (o overflow-x global do body impede o position: sticky).
    useEffect(() => {
        if (!haAlteracoes || !coluna.current) return undefined;
        const el = coluna.current;
        const medir = () => {
            const r = el.getBoundingClientRect();
            const css = getComputedStyle(el);
            const esquerda = r.left + parseFloat(css.paddingLeft);
            let largura = r.width - parseFloat(css.paddingLeft) - parseFloat(css.paddingRight);
            // Em md+ o botão flutuante da Aqua ocupa o canto inferior direito.
            if (window.innerWidth >= 768) largura = Math.min(largura, window.innerWidth - 112 - esquerda);
            setBarra({ left: esquerda, width: largura });
        };
        medir();
        const ro = new ResizeObserver(medir);
        ro.observe(el);
        window.addEventListener("resize", medir);
        return () => {
            ro.disconnect();
            window.removeEventListener("resize", medir);
        };
    }, [haAlteracoes]);

    const visiveis = useMemo(() => {
        const alvo = pesquisa.trim().toLowerCase();
        return clientes.filter((c) => {
            if (zona !== "todas" && String(c.zona_id) !== zona) return false;
            if (filtro === "sem" && c.divida != null) return false;
            if (filtro === "com" && c.divida == null) return false;
            if (filtro === "bloqueadas" && !c.bloqueada) return false;
            if (filtro === "alterados" && !alteracoes.some((a) => a.cliente.id === c.id)) return false;
            if (!alvo) return true;
            return [c.nome, c.numero_cliente, c.telefone].some((v) => String(v ?? "").toLowerCase().includes(alvo));
        });
    }, [clientes, pesquisa, zona, filtro, alteracoes]);

    const chips = [
        { chave: "todos", rotulo: "Todos", contagem: clientes.length },
        { chave: "sem", rotulo: "Sem dívida inicial", contagem: totais.sem },
        { chave: "com", rotulo: "Com dívida inicial", contagem: totais.com },
        { chave: "alterados", rotulo: "Por gravar", contagem: alteracoes.length },
        { chave: "bloqueadas", rotulo: "Já com pagamentos", contagem: totais.bloqueadas },
    ];

    const saltar = (evento, indice) => {
        if (evento.key !== "Enter") return;
        evento.preventDefault();
        const seguinte = visiveis.slice(indice + 1).find((c) => !c.bloqueada);
        if (seguinte) {
            entradas.current[seguinte.id]?.focus();
            entradas.current[seguinte.id]?.select();
        } else if (alteracoes.length) {
            setConfirmar(true);
        }
    };

    const gravar = () => {
        router.post(
            "/clientes/dividas-iniciais",
            { linhas: alteracoes.map((a) => ({ numero_cliente: a.cliente.numero_cliente, valor: a.valor })) },
            {
                preserveScroll: true,
                onStart: () => setAGravar(true),
                onFinish: () => setAGravar(false),
                onSuccess: () => { setValores({}); setConfirmar(false); },
            },
        );
    };

    const estado = (rotulo, valor, detalhe, tom) => (
        <div className="flex min-w-0 flex-col gap-1 px-5 py-4">
            <span className="text-[13px] text-slate-500 dark:text-slate-400">{rotulo}</span>
            <span className="text-2xl font-bold tabular-nums text-ink dark:text-[#F2F5FB]">{valor}</span>
            {detalhe && <span className={cn("text-[13px] font-semibold", tom === "amber" ? "text-amber-700 dark:text-amber-300" : "text-slate-500 dark:text-slate-400")}>{detalhe}</span>}
        </div>
    );

    const contagem = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;

    return (
        <AdminLayout>
            <Head title="Dívidas iniciais" />
            <div ref={coluna} className={cn("mx-auto flex max-w-7xl flex-col gap-6 px-4 sm:px-6 lg:px-8", haAlteracoes && "pb-48 md:pb-24")}>
                <Link href="/clientes" className="inline-flex items-center gap-2 self-start text-sm font-semibold text-cyan-700 hover:text-cyan-800 dark:text-cyan-400">
                    <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Clientes
                </Link>
                <CabecalhoLista
                    titulo="Dívidas iniciais"
                    resumo="O que cada cliente já devia antes de entrar no sistema. Escreva o valor na linha do cliente, Enter passa ao seguinte, e grave tudo no fim."
                >
                    <SecondaryButton type="button" onClick={() => setImportar(true)} className="min-h-[48px]">
                        <FileSpreadsheet className="h-4 w-4" aria-hidden="true" />
                        Importar Excel
                    </SecondaryButton>
                </CabecalhoLista>

                <AnimatedPanel className="grid grid-cols-2 divide-[#E8ECF4] lg:grid-cols-4 lg:divide-x dark:divide-slate-800">
                    {estado("Dívida inicial registada", formatMoney(totais.valor), contagem(totais.com, "cliente", "clientes"))}
                    {estado("Sem dívida inicial", totais.sem, totais.sem > 0 ? "Por registar, se deverem" : "Todos registados", totais.sem > 0 ? "amber" : undefined)}
                    {estado("Por gravar", alteracoes.length, alteracoes.length ? `Total depois: ${formatMoney(totalDepois)}` : "Nada escrito ainda")}
                    {estado("Já com pagamentos", totais.bloqueadas, totais.bloqueadas ? "Não se podem alterar" : null)}
                </AnimatedPanel>

                <AnimatedPanel className="overflow-hidden">
                    <div className="flex flex-col gap-3 border-b border-[#E8ECF4] px-[18px] py-3.5 dark:border-slate-800">
                        <div className="flex flex-wrap gap-2.5">
                            <label className="flex min-h-[44px] flex-[1_1_260px] items-center gap-2.5 rounded-[10px] border border-[#DDE2EE] px-3 focus-within:border-cyan-500 focus-within:shadow-[0_0_0_4px_rgba(0,89,255,0.18)] dark:border-slate-800 dark:bg-[#1E232D]">
                                <Search className="h-[18px] w-[18px] text-slate-500 dark:text-slate-400" aria-hidden="true" />
                                <input
                                    type="search"
                                    value={pesquisa}
                                    onChange={(e) => setPesquisa(e.target.value)}
                                    placeholder="Nome, nº de cliente ou telefone"
                                    aria-label="Procurar cliente"
                                    className="min-w-0 flex-1 border-0 bg-transparent p-0 text-[15px] focus:!border-0 focus:!shadow-none focus:ring-0 dark:text-[#F2F5FB]"
                                />
                            </label>
                            <select value={zona} onChange={(e) => setZona(e.target.value)} className={campo} aria-label="Zona">
                                <option value="todas">Todas as zonas</option>
                                {zonas.map((z) => <option key={z.id} value={String(z.id)}>{z.nome}</option>)}
                            </select>
                        </div>
                        <div role="group" aria-label="Situação" className="flex flex-wrap gap-2">
                            {chips.map((chip) => {
                                const on = chip.chave === filtro;
                                return (
                                    <button
                                        key={chip.chave}
                                        type="button"
                                        aria-pressed={on}
                                        onClick={() => setFiltro(chip.chave)}
                                        className={cn(
                                            "min-h-[40px] rounded-full border px-3.5 text-sm font-semibold transition-colors",
                                            on
                                                ? "border-[#B9CCFF] bg-cyan-100 text-brand dark:border-[rgba(110,162,255,0.32)] dark:bg-[rgba(110,162,255,0.16)] dark:text-cyan-300"
                                                : "border-[#DDE2EE] bg-white text-ink hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-[#F2F5FB] dark:hover:bg-[#1E232D]",
                                        )}
                                    >
                                        {chip.rotulo} <span className="tabular-nums opacity-80">{chip.contagem}</span>
                                    </button>
                                );
                            })}
                        </div>
                    </div>

                    {visiveis.length === 0 ? (
                        <EstadoVazio ilustracao="pesquisa" titulo={pesquisa ? `Nenhum cliente com “${pesquisa}”` : "Ninguém nesta situação"}>
                            Mude a pesquisa, a zona ou o filtro para ver outros clientes.
                        </EstadoVazio>
                    ) : (
                        <div className="overflow-x-auto">
                            <table className="w-full min-w-[640px] text-left text-sm">
                                <thead className="border-b border-[#E8ECF4] bg-[#F7F9FD] text-xs font-bold tracking-[0.6px] text-slate-500 dark:border-slate-800 dark:bg-white/[0.02] dark:text-slate-400">
                                    <tr>
                                        <th className="px-5 py-3">CLIENTE</th>
                                        <th className="px-3 py-3">ZONA</th>
                                        <th className="px-3 py-3 text-right">REGISTADA</th>
                                        <th className="px-3 py-3">DÍVIDA INICIAL (MT)</th>
                                        <th className="px-5 py-3">ESTADO</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-[#EEF1F7] dark:divide-slate-800">
                                    {visiveis.map((c, i) => {
                                        const escrito = c.id in valores ? valores[c.id] : "";
                                        const lido = c.id in valores ? lerValor(escrito) : null;
                                        const invalido = Number.isNaN(lido);
                                        const alteracao = alteracoes.find((a) => a.cliente.id === c.id);
                                        return (
                                            <tr key={c.id} className={cn(alteracao && "bg-cyan-50/60 dark:bg-cyan-950/20")}>
                                                <td className="px-5 py-3">
                                                    <Link href={`/clientes/${c.numero_cliente}`} className="flex flex-col text-ink dark:text-[#F2F5FB]">
                                                        <strong className="text-[15px]">{c.nome}</strong>
                                                        <span className="text-[13px] text-slate-500 dark:text-slate-400">{c.numero_cliente} · {c.telefone ?? "sem telefone"}</span>
                                                    </Link>
                                                </td>
                                                <td className="px-3 py-3 text-slate-600 dark:text-slate-300">{c.zona ?? "—"}</td>
                                                <td className="whitespace-nowrap px-3 py-3 text-right tabular-nums">
                                                    {c.divida != null ? <span className="font-semibold text-ink dark:text-[#F2F5FB]">{formatMoney(c.divida)}</span> : <span className="text-slate-400">—</span>}
                                                </td>
                                                <td className="px-3 py-2">
                                                    {c.bloqueada ? (
                                                        <span className="inline-flex min-h-[44px] items-center gap-1.5 text-[13px] text-slate-500 dark:text-slate-400">
                                                            <Lock className="h-3.5 w-3.5" aria-hidden="true" /> Já tem pagamentos
                                                        </span>
                                                    ) : (
                                                        <input
                                                            ref={(el) => { entradas.current[c.id] = el; }}
                                                            type="text"
                                                            inputMode="decimal"
                                                            enterKeyHint="next"
                                                            value={escrito}
                                                            placeholder={c.divida != null ? String(c.divida).replace(".", ",") : "0,00"}
                                                            onChange={(e) => setValores((v) => ({ ...v, [c.id]: e.target.value }))}
                                                            onKeyDown={(e) => saltar(e, i)}
                                                            aria-label={`Dívida inicial de ${c.nome}`}
                                                            aria-invalid={invalido || undefined}
                                                            className={cn(campo, "w-36 text-right tabular-nums", invalido && "border-rose-400 dark:border-rose-500")}
                                                        />
                                                    )}
                                                </td>
                                                <td className="px-5 py-3">
                                                    {invalido ? <StatusBadge tone="rose">Valor inválido</StatusBadge>
                                                        : alteracao?.tipo === "nova" ? <StatusBadge tone="cyan">Nova</StatusBadge>
                                                        : alteracao?.tipo === "corrigir" ? <StatusBadge tone="amber">Corrigir</StatusBadge>
                                                        : alteracao?.tipo === "remover" ? <StatusBadge tone="slate">Remover</StatusBadge>
                                                        : c.divida != null ? <StatusBadge tone="emerald">Registada</StatusBadge>
                                                        : <span className="text-slate-400 dark:text-slate-500">—</span>}
                                                </td>
                                            </tr>
                                        );
                                    })}
                                </tbody>
                            </table>
                        </div>
                    )}
                </AnimatedPanel>

                {haAlteracoes && barra && (
                    <div
                        style={{ left: barra.left, width: barra.width }}
                        className="fixed bottom-[calc(120px+env(safe-area-inset-bottom))] z-30 rounded-2xl border border-[#DDE2EE] bg-white/95 px-4 py-3 shadow-[0_8px_28px_rgba(3,9,35,0.14)] backdrop-blur md:bottom-4 dark:border-slate-800 dark:bg-[#171B23]/95">
                        <div className="flex flex-wrap items-center justify-between gap-3">
                            <p className="text-sm text-slate-600 dark:text-slate-300">
                                <strong className="text-ink dark:text-[#F2F5FB]">{contagem(alteracoes.length, "alteração", "alterações")}</strong> por gravar
                                {invalidos > 0 && <span className="text-rose-700 dark:text-rose-300"> · {contagem(invalidos, "valor inválido", "valores inválidos")} (ignorado)</span>}
                            </p>
                            <div className="flex gap-2">
                                <SecondaryButton type="button" onClick={() => setValores({})}>Descartar</SecondaryButton>
                                <PrimaryButton type="button" onClick={() => setConfirmar(true)}>Gravar {alteracoes.length}</PrimaryButton>
                            </div>
                        </div>
                    </div>
                )}
            </div>

            <Modal show={confirmar} onClose={() => setConfirmar(false)} title="Gravar dívidas iniciais" maxWidth="lg">
                <div className="flex flex-col gap-4">
                    <div className="grid grid-cols-3 gap-3">
                        {[
                            ["Novas", alteracoes.filter((a) => a.tipo === "nova").length],
                            ["Corrigidas", alteracoes.filter((a) => a.tipo === "corrigir").length],
                            ["Removidas", alteracoes.filter((a) => a.tipo === "remover").length],
                        ].map(([rotulo, n]) => (
                            <div key={rotulo} className="rounded-xl border border-[#E8ECF4] px-3 py-2.5 dark:border-slate-800">
                                <p className="text-xs text-slate-500 dark:text-slate-400">{rotulo}</p>
                                <p className="text-xl font-bold tabular-nums text-ink dark:text-[#F2F5FB]">{n}</p>
                            </div>
                        ))}
                    </div>
                    <ul className="max-h-[40dvh] divide-y divide-[#EEF1F7] overflow-auto rounded-xl border border-[#E8ECF4] text-sm dark:divide-slate-800 dark:border-slate-800">
                        {alteracoes.map((a) => (
                            <li key={a.cliente.id} className="flex items-center justify-between gap-3 px-3 py-2">
                                <span className="min-w-0 truncate"><strong className="text-ink dark:text-[#F2F5FB]">{a.cliente.nome}</strong> <span className="text-slate-500">{a.cliente.numero_cliente}</span></span>
                                <span className="whitespace-nowrap tabular-nums">
                                    {a.cliente.divida != null && <span className="text-slate-400 line-through">{formatMoney(a.cliente.divida)} </span>}
                                    {a.tipo === "remover" ? "remover" : formatMoney(a.valor)}
                                </span>
                            </li>
                        ))}
                    </ul>
                    <p className="text-sm text-slate-600 dark:text-slate-300">
                        Dívida inicial total depois de gravar: <strong className="tabular-nums text-ink dark:text-[#F2F5FB]">{formatMoney(totalDepois)}</strong>. Cada dívida fica numa factura própria e vence a dia 10 do próximo mês.
                    </p>
                    <div className="flex justify-end gap-2">
                        <SecondaryButton type="button" onClick={() => setConfirmar(false)}>Voltar</SecondaryButton>
                        <PrimaryButton type="button" onClick={gravar} disabled={aGravar}>{aGravar ? "A gravar…" : `Gravar ${alteracoes.length}`}</PrimaryButton>
                    </div>
                </div>
            </Modal>

            <ImportarDividas show={importar} onClose={() => setImportar(false)} />
        </AdminLayout>
    );
}
