import { router, usePage } from "@inertiajs/react";
import { ArrowLeft, ArrowRight, Sparkles } from "lucide-react";
import { useState } from "react";
import Modal from "@/Components/Modal";
import PrimaryButton from "@/Components/PrimaryButton";
import SecondaryButton from "@/Components/SecondaryButton";
import { cn } from "@/lib/utils";

// Mostra a novidade do sistema que o utilizador ainda não viu. Ao fechar, o
// servidor regista que já a viu e ela não volta a aparecer. Uma novidade
// "guiada" mostra um passo de cada vez e pode terminar com um botão que leva
// à página onde se faz o que foi explicado.
export default function NovidadesModal() {
    const { novidade } = usePage().props;
    const [fechada, setFechada] = useState(null);
    const [passo, setPasso] = useState(0);

    if (!novidade) return null;

    const marcarVista = (opcoes = {}) => {
        setFechada(novidade.id);
        router.post("/novidades/vista", {}, { preserveScroll: true, preserveState: true, only: ["novidade"], ...opcoes });
    };
    const fechar = () => marcarVista();
    const irParaAccao = () => marcarVista({ onFinish: () => router.visit(novidade.accao.href) });

    const cabecalho = (
        <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-cyan-50 text-cyan-700 dark:bg-cyan-950/50 dark:text-cyan-300">
                <Sparkles className="h-5 w-5" aria-hidden="true" />
            </span>
            <div>
                <p className="text-lg font-semibold text-ink dark:text-white">{novidade.titulo}</p>
                {novidade.resumo && <p className="mt-1 text-sm leading-5 text-slate-600 dark:text-slate-300">{novidade.resumo}</p>}
            </div>
        </div>
    );

    if (!novidade.guiada) {
        return (
            <Modal show={fechada !== novidade.id} onClose={fechar} title="Novidades do sistema" maxWidth="lg">
                {cabecalho}
                <ul className="mt-5 space-y-4">
                    {novidade.novidades.map((item) => (
                        <li key={item.titulo} className="border-l-2 border-cyan-600 pl-3">
                            <p className="text-sm font-semibold text-ink dark:text-white">{item.titulo}</p>
                            <p className="mt-0.5 text-sm leading-5 text-slate-600 dark:text-slate-400">{item.texto}</p>
                        </li>
                    ))}
                </ul>
                <div className="mt-6 flex justify-end">
                    <PrimaryButton type="button" onClick={fechar}>Entendi</PrimaryButton>
                </div>
            </Modal>
        );
    }

    const total = novidade.novidades.length;
    const actual = novidade.novidades[Math.min(passo, total - 1)];
    const ultimo = passo >= total - 1;

    return (
        <Modal show={fechada !== novidade.id} onClose={fechar} title="Novidades do sistema" maxWidth="lg">
            {cabecalho}
            <div className="mt-5 rounded-xl border border-[#E8ECF4] p-4 dark:border-slate-800" aria-live="polite">
                <p className="text-xs font-bold uppercase tracking-[1px] text-cyan-700 dark:text-cyan-400">
                    Passo {passo + 1} de {total}
                </p>
                <p className="mt-1.5 text-base font-semibold text-ink dark:text-white">{actual.titulo}</p>
                <p className="mt-1 text-sm leading-6 text-slate-600 dark:text-slate-300">{actual.texto}</p>
            </div>
            <div className="mt-4 flex justify-center gap-1.5" aria-hidden="true">
                {novidade.novidades.map((item, i) => (
                    <button
                        key={item.titulo}
                        type="button"
                        tabIndex={-1}
                        onClick={() => setPasso(i)}
                        className={cn("h-2 rounded-full transition-all", i === passo ? "w-6 bg-cyan-600" : "w-2 bg-slate-300 dark:bg-slate-600")}
                    />
                ))}
            </div>
            <div className="mt-5 flex flex-wrap items-center justify-between gap-2">
                <button type="button" onClick={fechar} className="min-h-[44px] px-2 text-sm font-semibold text-slate-500 hover:text-slate-700 dark:text-slate-400">
                    Saltar
                </button>
                <div className="flex gap-2">
                    {passo > 0 && (
                        <SecondaryButton type="button" onClick={() => setPasso((p) => p - 1)}>
                            <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Anterior
                        </SecondaryButton>
                    )}
                    {!ultimo ? (
                        <PrimaryButton type="button" onClick={() => setPasso((p) => p + 1)}>
                            Seguinte <ArrowRight className="h-4 w-4" aria-hidden="true" />
                        </PrimaryButton>
                    ) : novidade.accao ? (
                        <PrimaryButton type="button" onClick={irParaAccao}>
                            {novidade.accao.rotulo} <ArrowRight className="h-4 w-4" aria-hidden="true" />
                        </PrimaryButton>
                    ) : (
                        <PrimaryButton type="button" onClick={fechar}>Entendi</PrimaryButton>
                    )}
                </div>
            </div>
        </Modal>
    );
}
