import { Head, Link, router, useForm, usePage } from "@inertiajs/react";
import {
    AlertTriangle,
    Ban,
    Banknote,
    BarChart3,
    CheckCircle2,
    ChevronDown,
    CreditCard,
    Download,
    Eye,
    FileStack,
    FileText,
    GitCompare,
    Loader2,
    Pencil,
    Plus,
    Printer,
    TrendingDown,
    TrendingUp,
} from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useMemo, useRef, useState } from "react";
import AdminLayout from "@/Layouts/AdminLayout";
import AnimatedPanel from "@/Components/AnimatedPanel";
import ConfirmDialog from "@/Components/ConfirmDialog";
import FuseDanger from "@/Components/FuseDanger";
import DataTable from "@/Components/DataTable/DataTable";
import { Campo, Campos, Destaque, Destaques, Explicacao, MaisDetalhes, SeccaoDetalhe } from "@/Components/DataTable/Detalhe";
import InlineNotice from "@/Components/InlineNotice";
import InputError from "@/Components/InputError";
import InputLabel from "@/Components/InputLabel";
import AbasEstado from "@/Components/AbasEstado";
import CabecalhoLista, { AvisoMesFechado } from "@/Components/CabecalhoLista";
import SeletorMes from "@/Components/SeletorMes";
import { mesReferenciaActual } from "@/lib/mesReferencia";
import ListaPesquisavel from "@/Components/ListaPesquisavel";
import Modal from "@/Components/Modal";
import PrimaryButton from "@/Components/PrimaryButton";
import SecondaryButton from "@/Components/SecondaryButton";
import StatusBadge from "@/Components/StatusBadge";
import Textarea from "@/Components/Textarea";
import TextInput from "@/Components/TextInput";
import FacturaA4 from "@/Components/print/FacturaA4";
import { cn, formatDate, formatDateTime, formatMoney, formatNumero, formatVolume } from "@/lib/utils";
import { consumoLeitura } from "@/lib/consumoLeitura";
import useAbrirNovo from "@/hooks/useAbrirNovo";
import { baixarElementoComoPdf } from "@/lib/pdf";

const meses = [
    "Jan", "Fev", "Mar", "Abr", "Mai", "Jun",
    "Jul", "Ago", "Set", "Out", "Nov", "Dez",
];

const estadoFacturaConfig = {
    paga: { label: "Paga", tone: "emerald" },
    pendente: { label: "Por pagar", tone: "slate" },
    parcial: { label: "Parcial", tone: "cyan" },
    anulada: { label: "Anulada", tone: "slate" },
    transferida: { label: "Transferida", tone: "slate" },
};

const tipoConfig = {
    consumo: { label: "Consumo", tone: "cyan" },
    consumo_estimado: { label: "Consumo estimado", tone: "amber" },
    ligacao: { label: "Ligação", tone: "amber" },
    saldo_inicial: { label: "Dívida inicial", tone: "slate" },
};

const periodoOrdinal = (p) => Number(p.ano) * 12 + Number(p.mes);

// Valores que o servidor assume quando o parâmetro não vem no URL.
const padroes = { periodo: "todos", estado: "todos", com_multa: "0", sort: "factura", dir: "desc" };

const consumoDe = (factura) => factura.leitura ? consumoLeitura(factura.leitura) : (factura.consumo_m3 ?? null);

// "Vencida" não é um estado guardado: pendente/parcial com o prazo ultrapassado.
const dataHoje = () => {
    const hoje = new Date();
    const mes = String(hoje.getMonth() + 1).padStart(2, "0");
    const dia = String(hoje.getDate()).padStart(2, "0");

    return `${hoje.getFullYear()}-${mes}-${dia}`;
};

const estaVencida = (factura) =>
    ["pendente", "parcial"].includes(factura.estado) &&
    Boolean(factura.data_vencimento) &&
    factura.data_vencimento < dataHoje();

function FacturaLink({ factura }) {
    return (
        <Link
            href={`/facturas/${factura.numero_factura}`}
            prefetch="hover"
            cacheFor="5m"
            cacheTags="factura"
            className="whitespace-nowrap font-semibold text-cyan-700 underline-offset-2 hover:underline dark:text-cyan-300"
        >
            {factura.numero_factura}
        </Link>
    );
}

// Nas facturas parciais mostra o que ainda falta pagar (não o total).
function EmFalta({ factura }) {
    if (factura.estado !== "parcial" && !(factura.estado === "pendente" && Number(factura.total_pago) > 0)) return null;

    return (
        <span className="block text-xs font-medium text-cyan-700 dark:text-cyan-300">
            Em falta {formatMoney(factura.em_falta)}
        </span>
    );
}

function ExplicacaoMulta({ factura }) {
    const tarifa = factura.cliente?.tarifa;
    if (!tarifa || !estaVencida(factura)) return null;

    const percentagem = formatNumero(Number(tarifa.percentagem_multa) * 100, 0);
    const prevista = Number(factura.multa_prevista ?? 0);

    return (
        <Explicacao tom={prevista > 0 ? "aviso" : "info"} titulo={prevista > 0 ? "Multa por atraso" : "Sem multa aplicável"} className="mt-4">
            {prevista > 0
                ? `Multa prevista: ${formatMoney(prevista)} (${percentagem}% do saldo em atraso elegível). A multa é obrigatória e está incluída no montante a pagar.`
                : `A multa de ${percentagem}% aplica-se depois do vencimento e faz parte do saldo a pagar. Não pode ser excluída pelo caixa.`}
        </Explicacao>
    );
}

// O que cada estado quer dizer, em linguagem simples.
function explicarEstado(factura) {
    const vencimento = formatDate(factura.data_vencimento);
    const falta = formatMoney(factura.em_falta ?? factura.total_pagar);

    switch (factura.estado) {
        case "paga":
            return { tom: "sucesso", titulo: "Paga", texto: "Foi totalmente paga. Não há mais nada a cobrar." };
        case "anulada":
            return {
                tom: "neutro",
                titulo: "Anulada",
                texto: `Foi cancelada por ${factura.anulada_por?.name ?? "—"} em ${formatDate(factura.anulada_em)}${factura.motivo_anulacao ? `. Motivo: ${factura.motivo_anulacao}` : ""}. Já não conta como dívida e não pode receber pagamentos.`,
            };
        case "transferida":
            return { tom: "neutro", titulo: "Saldo transferido", texto: `O saldo desta factura foi consolidado na factura ${factura.factura_seguinte?.numero_factura ?? "seguinte"}. Consulte a factura seguinte para efectuar o pagamento.` };
        case "parcial":
            return factura.esta_vencida
                ? { tom: "perigo", titulo: "Parcial e vencida", texto: `Já foi paga em parte, mas o prazo terminou em ${vencimento} e ainda faltam ${falta}. Pode continuar a ser paga aos poucos até ficar totalmente paga.` }
                : { tom: "info", titulo: "Parcialmente paga", texto: `Já recebeu ${formatMoney(factura.total_pago)}; faltam ${falta}. Pode ser paga em várias vezes, até ${vencimento} ou depois, até ficar totalmente paga.` };
        default:
            return factura.esta_vencida
                ? { tom: "perigo", titulo: "Vencida", texto: `O prazo de pagamento terminou em ${vencimento} e ainda não foi paga (faltam ${falta}). Continua em aberto e conta como dívida do cliente.` }
                : { tom: "aviso", titulo: "Por pagar", texto: `Ainda não recebeu nenhum pagamento. Pode ser paga até ${vencimento} (faltam ${falta}).` };
    }
}

function diasDesde(data) {
    if (!data) return 0;
    const inicio = new Date(String(data).slice(0, 10) + "T00:00:00");
    return Math.max(0, Math.floor((Date.now() - inicio.getTime()) / 86400000));
}

function EstadoFactura({ factura }) {
    const estado = estadoFacturaConfig[factura.estado];
    const vencida = estaVencida(factura);
    const dias = vencida ? diasDesde(factura.data_vencimento) : 0;

    return (
        <>
            <div className="flex flex-wrap items-center gap-1.5">
                {vencida ? (
                    <StatusBadge tone={dias > 30 ? "rose" : "amber"} title={explicarEstado(factura).texto}>
                        {dias === 0 ? "Vence hoje" : `Vencida há ${dias} ${dias === 1 ? "dia" : "dias"}`}
                    </StatusBadge>
                ) : (
                    <StatusBadge tone={estado.tone} title={explicarEstado(factura).texto}>
                        {estado.label}
                    </StatusBadge>
                )}
                {vencida && factura.estado === "parcial" && <StatusBadge tone="cyan">Parcial</StatusBadge>}
            </div>
            {factura.estado === "anulada" && (
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    {factura.anulada_por?.name ?? "—"} &middot; {formatDate(factura.anulada_em)}
                </p>
            )}
        </>
    );
}

const colunas = [
    {
        chave: "cliente",
        titulo: "Cliente · Factura",
        ordenavel: true,
        render: (factura) => (
            <div className="flex flex-col">
                <strong className="text-[15px] text-ink dark:text-[#F2F5FB]">{factura.cliente?.nome ?? "Cliente removido"}</strong>
                <span className="flex flex-wrap items-center gap-1.5 text-[13px] text-slate-500 dark:text-slate-400">
                    <FacturaLink factura={factura} />
                    {factura.tipo === "ligacao" && <StatusBadge tone={tipoConfig.ligacao.tone}>{tipoConfig.ligacao.label}</StatusBadge>}
                    {factura.tipo === "saldo_inicial" && <StatusBadge tone={tipoConfig.saldo_inicial.tone}>{tipoConfig.saldo_inicial.label}</StatusBadge>}
                    {factura.tipo === "consumo_estimado" && <StatusBadge tone={tipoConfig.consumo_estimado.tone}>{tipoConfig.consumo_estimado.label}</StatusBadge>}
                </span>
            </div>
        ),
    },
    {
        chave: "periodo",
        titulo: "Mês",
        ordenavel: true,
        render: (factura) => `${meses[factura.mes - 1]}/${factura.ano}`,
    },
    {
        chave: "total",
        titulo: "Por pagar",
        ordenavel: true,
        direita: true,
        render: (factura) => (
            <>
                <span className="text-[15px] font-bold tabular-nums text-ink dark:text-[#F2F5FB]">
                    {formatMoney(["pendente", "parcial"].includes(factura.estado) ? (factura.em_falta ?? factura.total_pagar) : 0)}
                </span>
                {factura.estado === "parcial" && (
                    <p className="text-xs text-slate-500 dark:text-slate-400">de {formatMoney(factura.total_pagar)}</p>
                )}
            </>
        ),
    },
    { chave: "estado", titulo: "Estado", ordenavel: true, render: (factura) => <EstadoFactura factura={factura} /> },
];

const cartaoFactura = (factura) => (
    <div className="space-y-2">
        <div>
            <p className="flex flex-wrap items-center gap-1.5">
                <FacturaLink factura={factura} />
                {factura.tipo === "ligacao" && <StatusBadge tone={tipoConfig.ligacao.tone}>{tipoConfig.ligacao.label}</StatusBadge>}
                    {factura.tipo === "saldo_inicial" && <StatusBadge tone={tipoConfig.saldo_inicial.tone}>{tipoConfig.saldo_inicial.label}</StatusBadge>}
                {factura.tipo === "consumo_estimado" && <StatusBadge tone={tipoConfig.consumo_estimado.tone}>{tipoConfig.consumo_estimado.label}</StatusBadge>}
            </p>
            <p className="truncate text-sm text-slate-600 dark:text-slate-300">
                {factura.cliente?.nome ?? "Cliente removido"}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
                {meses[factura.mes - 1]}/{factura.ano}
            </p>
        </div>
        <p className="font-semibold text-ink dark:text-white">
            {formatMoney(factura.total_pagar)}
            <EmFalta factura={factura} />
        </p>
        <EstadoFactura factura={factura} />
    </div>
);

// Cartão expandido: o essencial da factura, o que o estado significa e,
// em "Mais detalhes", a composição do valor e quem emitiu.
const detalheFactura = {
    titulo: (factura) => factura.numero_factura,
    descricao: (factura) => factura.cliente?.nome ?? "Cliente removido",
    conteudo: (factura) => {
        const consumo = consumoDe(factura);
        const explicacao = explicarEstado(factura);
        const emAberto = ["pendente", "parcial"].includes(factura.estado);

        return (
            <>
                <Destaques>
                    <Destaque rotulo="Valor desta factura">{formatMoney(factura.total_pagar)}</Destaque>
                    {emAberto ? (
                        <Destaque rotulo="Em falta" tom={factura.esta_vencida ? "perigo" : "primario"}>
                            {formatMoney(factura.em_falta)}
                        </Destaque>
                    ) : (
                        <Destaque rotulo="Estado">
                            <EstadoFactura factura={factura} />
                        </Destaque>
                    )}
                </Destaques>

                <Explicacao tom={explicacao.tom} titulo={explicacao.titulo} className="mt-4">
                    {explicacao.texto}
                </Explicacao>

                <Campos className="mt-5">
                    <Campo rotulo="Período">
                        {meses[factura.mes - 1]}/{factura.ano}
                    </Campo>
                    <Campo rotulo="Vencimento">{formatDate(factura.data_vencimento)}</Campo>
                    {Number(factura.multa) > 0 && (
                        <Campo rotulo="Multa incluída" largo>
                            <span className="text-rose-600 dark:text-rose-400">{formatMoney(factura.multa)}</span>
                        </Campo>
                    )}
                    {Number(factura.multa_prevista) > 0 && (
                        <Campo rotulo="Multa por atraso (a confirmar no pagamento)" largo>
                            <span className="text-rose-600 dark:text-rose-400">{formatMoney(factura.multa_prevista)}</span>
                        </Campo>
                    )}
                </Campos>

                {emAberto && <ExplicacaoMulta factura={factura} />}

                {factura.pagamentos?.length > 0 && (
                    <SeccaoDetalhe titulo="Pagamentos aplicados a esta factura" icone={Banknote}>
                        <ul className="divide-y divide-border rounded-xl border border-border">
                            {factura.pagamentos.map((pagamento) => (
                                <li key={pagamento.id} className="flex items-center justify-between gap-3 px-4 py-3">
                                    <span>
                                        <Link href={`/pagamentos/${pagamento.numero_recibo}/imprimir`} className="font-medium text-primary hover:underline">{pagamento.numero_recibo}</Link>
                                        <span className="block text-sm text-muted-foreground">
                                            {formatDateTime(pagamento.pago_em ?? pagamento.created_at)}
                                        </span>
                                        {pagamento.valor_recibo != null && Math.abs(Number(pagamento.valor_recibo) - Number(pagamento.valor_pago)) > 0.005 && <span className="mt-1 block text-xs text-muted-foreground">Recibo total: {formatMoney(pagamento.valor_recibo)}. O restante foi aplicado a outras facturas.</span>}
                                    </span>
                                    <span className="shrink-0 text-right"><span className="block font-semibold text-foreground">{formatMoney(pagamento.valor_pago)}</span><span className="block text-xs text-muted-foreground">Aplicado nesta factura</span></span>
                                </li>
                            ))}
                        </ul>
                    </SeccaoDetalhe>
                )}

                <MaisDetalhes>
                    <Campos>
                        <Campo rotulo="Tipo">{tipoConfig[factura.tipo]?.label ?? tipoConfig.consumo.label}</Campo>
                        <Campo rotulo="Consumo">{consumo !== null ? formatVolume(consumo) : null}</Campo>
                        <Campo rotulo="Valor do consumo">{formatMoney(factura.valor_consumo)}</Campo>
                        {Number(factura.valor_acerto_leitura) > 0 && <Campo rotulo="Acerto de leituras estimadas">{formatMoney(factura.valor_acerto_leitura)}</Campo>}
                        <Campo rotulo="Saldo anterior actual">{formatMoney(factura.cobranca?.saldo_anterior_actual ?? factura.divida_anterior)}</Campo>
                        {factura.cobranca && <Campo rotulo="Total na emissão">{formatMoney(factura.cobranca.total_emitido)}</Campo>}
                        {factura.cobranca && <Campo rotulo="Saldo actual, incluindo anteriores">{formatMoney(factura.cobranca.saldo_actual)}</Campo>}
                        {Number(factura.cobranca?.multas_anteriores_actual ?? factura.multa_anterior) > 0 && <Campo rotulo="Multas anteriores em aberto">{formatMoney(factura.cobranca?.multas_anteriores_actual ?? factura.multa_anterior)}</Campo>}
                        <Campo rotulo="Multa">{formatMoney(factura.multa)}</Campo>
                        {factura.factura_seguinte && <Campo rotulo="Saldo apresentado anteriormente em"><FacturaLink factura={factura.factura_seguinte} /></Campo>}
                        <Campo rotulo="Emitida em">{formatDateTime(factura.created_at)}</Campo>
                        <Campo rotulo="Emitida por">{factura.gerada_por?.name}</Campo>
                    </Campos>
                </MaisDetalhes>
            </>
        );
    },
};

export default function Index({
    facturas,
    leiturasDisponiveis,
    primeirasLeituras = {},
    consumosAnteriores = {},
    facturasAnteriores = {},
    facturasIniciaisEditaveis = {},
    qrUrls = {},
    resumoMensal: resumoMensalProp,

    totais,
    mesReferencia,
    filtros,
    facturaAlvo = null,
    facturaAlvoInicialEditavel = false,
    accaoAlvo = null,
}) {
    const { flash, auth } = usePage().props;
    const ehAdministrador = auth.roles?.includes("administrador") ?? false;
    const [showModal, setShowModal] = useState(false);
    const [editando, setEditando] = useState(null);
    const [editandoInicial, setEditandoInicial] = useState(false);
    const [comparacao, setComparacao] = useState(null);
    const [paraAnular, setParaAnular] = useState(null);
    const [leituraSelecionada, setLeituraSelecionada] = useState(leiturasDisponiveis[0]?.id ?? "");
    const [resumoAberto, setResumoAberto] = useState(false);
    const [showLoteModal, setShowLoteModal] = useState(false);
    const [periodoLote, setPeriodoLote] = useState("");
    const [pdfAlvo, setPdfAlvo] = useState(null);
    const [aDescarregarId, setADescarregarId] = useState(null);
    const [facturaParaPagar, setFacturaParaPagar] = useState(null);
    const pdfRef = useRef(null);
    const ultimaFacturaTratadaRef = useRef(null);

    const form = useForm({ divida_anterior: "", multa: "", valor_consumo: "" });
    const loteForm = useForm({ mes: "", ano: "" });
    const anularForm = useForm({ motivo_anulacao: "" });

    // Filtros do painel. "Anulada" só aparece ao administrador; "mes_ano"
    // vem do resumo mensal e só aparece como chip.
    const filtrosConfig = useMemo(
        () => [
            {
                chave: "com_multa",
                rotulo: "Multas",
                tipo: "select",
                padrao: "0",
                opcoes: [
                    { valor: "0", rotulo: "Todas" },
                    { valor: "1", rotulo: "Com multa" },
                ],
            },
            {
                chave: "mes_ano",
                rotulo: "Mês",
                tipo: "oculto",
                padrao: "",
                opcoes: resumoMensalProp.map((g) => ({ valor: `${g.mes}/${g.ano}`, rotulo: `${meses[g.mes - 1]}/${g.ano}` })),
            },
        ],
        [ehAdministrador, resumoMensalProp],
    );

    // Clicar numa linha do resumo mensal: lista só as facturas desse mês.
    const filtrarPorMes = (mes, ano) =>
        router.get("/facturas", { mes_ano: `${mes}/${ano}` }, { preserveScroll: true, replace: true });

    // Chegou da ficha do cliente (?editar=ID / ?anular=ID): abre logo esse formulário.
    useEffect(() => {
        if (!facturaAlvo || !accaoAlvo) return;

        if (accaoAlvo === "editar" && facturaAlvo.estado === "pendente") abrirEdicao(facturaAlvo);
        if (accaoAlvo === "anular" && facturaAlvo.estado !== "anulada") abrirAnulacao(facturaAlvo);

        // Limpa o pedido do URL para um refresh não reabrir o formulário.
        window.history.replaceState(null, "", window.location.pathname);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    // Chegou aqui a partir de "Deseja emitir a factura agora?" (Leituras) —
    // pré-selecciona a leitura e abre logo o formulário de emissão.
    useEffect(() => {
        const params = new URLSearchParams(window.location.search);
        const leituraId = params.get("leitura_id");
        if (leituraId && leiturasDisponiveis.some((l) => String(l.id) === leituraId)) {
            setEditando(null);
            setLeituraSelecionada(leituraId);
            setShowModal(true);
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    // Depois de emitir uma factura, propõe o próximo passo natural: registar
    // o pagamento agora. Usa `flash.novaFactura` (disponível só no pedido
    // seguinte à criação) e desduplica pelo id para nunca reabrir o diálogo
    // numa navegação posterior não relacionada.
    useEffect(() => {
        const nova = flash.novaFactura;
        if (nova && nova.id !== ultimaFacturaTratadaRef.current) {
            ultimaFacturaTratadaRef.current = nova.id;
            setFacturaParaPagar(nova);
        }
    }, [flash.novaFactura]);

    const irParaRegistarPagamento = () => {
        if (!facturaParaPagar) return;
        router.visit(`/pagamentos?factura_id=${facturaParaPagar.id}`);
    };

    const periodosParaLote = useMemo(() => {
        const contagem = new Map();
        leiturasDisponiveis.forEach((l) => {
            const chave = `${l.mes}/${l.ano}`;
            const actual = contagem.get(chave) ?? { mes: l.mes, ano: l.ano, quantidade: 0 };
            actual.quantidade += 1;
            contagem.set(chave, actual);
        });
        return [...contagem.entries()].sort((a, b) => periodoOrdinal(b[1]) - periodoOrdinal(a[1]));
    }, [leiturasDisponiveis]);

    const resumoMensal = useMemo(() => {
        return resumoMensalProp.map((grupo, index) => {
            const anterior = resumoMensalProp[index + 1];
            const variacao = anterior && Number(anterior.total) > 0
                ? ((Number(grupo.total) - Number(anterior.total)) / Number(anterior.total)) * 100
                : null;
            return { ...grupo, variacao };
        });
    }, [resumoMensalProp]);

    const abrirNova = () => {
        setEditando(null);
        setLeituraSelecionada(leiturasDisponiveis[0]?.id ?? "");
        setShowModal(true);
    };
    useAbrirNovo(abrirNova);

    const abrirEdicao = (factura) => {
        setEditando(factura);
        setEditandoInicial(Boolean(facturasIniciaisEditaveis[factura.id] || (facturaAlvo?.id === factura.id && facturaAlvoInicialEditavel)));
        form.setData({
            divida_anterior: factura.divida_anterior,
            multa: factura.multa,
            valor_consumo: factura.valor_consumo,
        });
        form.clearErrors();
        setShowModal(true);
    };

    const submitNovaFactura = (event) => {
        event.preventDefault();
        if (!leituraSelecionada) return;

        router.post(
            "/facturas",
            { leitura_id: leituraSelecionada },
            { onSuccess: () => setShowModal(false) },
        );
    };

    const submitEdicao = (event) => {
        event.preventDefault();
        form.put(`/facturas/${editando.numero_factura}`, { onSuccess: () => setShowModal(false) });
    };

    const abrirAnulacao = (factura) => {
        anularForm.reset();
        anularForm.clearErrors();
        setParaAnular(factura);
    };

    const confirmarAnulacao = (event) => {
        event?.preventDefault();
        if (!paraAnular) return;
        anularForm.delete(`/facturas/${paraAnular.numero_factura}`, {
            preserveScroll: true,
            onSuccess: () => setParaAnular(null),
        });
    };

    const abrirComparacao = (factura) => {
        setComparacao({ actual: factura, anterior: facturasAnteriores[factura.id] ?? null });
    };

    const abrirLote = () => {
        const primeiro = periodosParaLote[0];
        const chave = primeiro ? primeiro[0] : "";
        setPeriodoLote(chave);
        if (primeiro) loteForm.setData((d) => ({ ...d, mes: primeiro[1].mes, ano: primeiro[1].ano }));
        loteForm.clearErrors();
        setShowLoteModal(true);
    };

    const selecionarPeriodoLote = (chave) => {
        setPeriodoLote(chave);
        const [mes, ano] = chave.split("/");
        loteForm.setData((d) => ({ ...d, mes, ano }));
    };

    const submitLote = (event) => {
        event.preventDefault();
        loteForm.post("/facturas/emitir-lote", { onSuccess: () => setShowLoteModal(false) });
    };

    const iniciarDescarga = (factura) => {
        if (aDescarregarId) return;
        setADescarregarId(factura.id);
        setPdfAlvo({
            factura,
            primeiraLeitura: primeirasLeituras[factura.id] ?? false,
            consumoAnterior: consumosAnteriores[factura.id] ?? null,
            qrUrl: qrUrls[factura.id],
        });
    };

    useEffect(() => {
        if (!pdfAlvo || !pdfRef.current) return;
        let cancelado = false;

        (async () => {
            try {
                await baixarElementoComoPdf(pdfRef.current, `factura-${pdfAlvo.factura.numero_factura}.pdf`, "a4");
            } catch (erro) {
                console.error("Falha ao gerar o PDF:", erro);
            } finally {
                if (!cancelado) {
                    setPdfAlvo(null);
                    setADescarregarId(null);
                }
            }
        })();

        return () => {
            cancelado = true;
        };
    }, [pdfAlvo]);

    // "Imprimir filtradas": reaproveita os filtros actuais do URL (sem página nem ordenação).
    const urlImprimirFiltradas = () => {
        const params = new URLSearchParams(typeof window === "undefined" ? "" : window.location.search);
        ["page", "sort", "dir"].forEach((chave) => params.delete(chave));
        // O mês do seletor vira o filtro "mes_ano" que a impressão já entende.
        const mes = params.get("mes");
        if (mes) {
            const [ano, m] = mes.split("-");
            params.set("mes_ano", `${Number(m)}/${ano}`);
            params.delete("mes");
            params.delete("periodo");
        }
        return `/facturas/imprimir-lote?${params.toString()}`;
    };

    const semResultados = facturas.total === 0;

    const accoesFactura = (factura) => {
        const numero = factura.numero_factura;
        const emAberto = ["pendente", "parcial"].includes(factura.estado);
        const imprimir = { icone: Printer, rotulo: "Imprimir", href: `/facturas/${factura.numero_factura}/imprimir` };
        const aDescarregar = aDescarregarId === factura.id;

        return {
            principal: emAberto
                ? { icone: CreditCard, curto: "Receber", destaque: true, rotulo: `Receber pagamento da factura ${numero}`, href: `/pagamentos?factura_id=${factura.id}` }
                : factura.estado === "paga"
                  ? { ...imprimir, curto: "Imprimir", rotulo: `Imprimir factura ${numero}` }
                  : undefined,
            menu: [
                { icone: Eye, rotulo: "Ver factura explicada", href: `/facturas/${factura.numero_factura}` },
                ...(factura.estado === "paga" ? [] : [imprimir]),
                {
                    icone: aDescarregar ? Loader2 : Download,
                    rotulo: aDescarregar ? "A gerar PDF…" : "Descarregar PDF",
                    disabled: aDescarregar,
                    motivo: "Já está a ser gerado um PDF.",
                    onClick: () => iniciarDescarga(factura),
                },
                {
                    icone: GitCompare,
                    rotulo: "Comparar com período anterior",
                    disabled: !facturasAnteriores[factura.id],
                    motivo: "Este cliente não tem factura de um período anterior.",
                    onClick: () => abrirComparacao(factura),
                },
                {
                    icone: Pencil,
                    rotulo: "Editar",
                    disabled: factura.estado !== "pendente",
                    motivo: "Só facturas por pagar, sem pagamentos registados, podem ser editadas.",
                    onClick: () => abrirEdicao(factura),
                },
                {
                    icone: Ban,
                    rotulo: "Anular",
                    tone: "danger",
                    separadorAntes: true,
                    disabled: factura.estado === "anulada",
                    motivo: "Esta factura já está anulada.",
                    onClick: () => abrirAnulacao(factura),
                },
            ],
        };
    };

    const selecao = {
        acoes: [
            {
                rotulo: "Imprimir / PDF",
                icone: Printer,
                href: (ids) => {
                    const params = new URLSearchParams();
                    params.set("ids", ids.map((id) => String(id)).join(","));
                    return `/facturas/imprimir-lote?${params.toString()}`;
                },
                target: "_blank",
            },
        ],
    };
    const { ciclo } = usePage().props;
    const eActual = mesReferencia.eActual;
    const mesCiclo = ciclo?.mes ?? "";
    const prontasCiclo = periodosParaLote.find(([, p]) => p.mes === mesReferenciaActual().mes && p.ano === mesReferenciaActual().ano)?.[1]?.quantidade ?? 0;
    const mostrarFacturarMes = eActual && (totais.numeroFacturas === 0 || prontasCiclo > 0);
    const separador = filtros.estado === "aberto" ? "aberto" : ["vencida", "paga"].includes(filtros.estado) ? filtros.estado : filtros.estado === "anulada" ? "anulada" : "todos";
    const abasLista = [
        { chave: "aberto", rotulo: "Por pagar" },
        { chave: "vencida", rotulo: "Vencidas" },
        { chave: "paga", rotulo: "Pagas" },
        { chave: "todos", rotulo: "Todas" },
        ...(ehAdministrador ? [{ chave: "anulada", rotulo: "Anuladas" }] : []),
    ];
    const escolherSeparador = (aba) => {
        const params = { ...(filtros.mes ? { mes: filtros.mes } : {}), ...(filtros.search ? { search: filtros.search } : {}) };
        if (aba.chave !== "todos") params.estado = aba.chave;
        router.get("/facturas", params, { preserveScroll: true, preserveState: true, replace: true });
    };

    return (
        <AdminLayout>
            <Head title="Facturas" />

            <div className="mx-auto flex max-w-7xl flex-col gap-6 px-4 sm:px-6 lg:px-8">
                <CabecalhoLista
                    contexto={eActual ? `Ciclo de ${mesCiclo} · dia ${ciclo?.dia ?? ""} de ${ciclo?.dias ?? ""}` : `Facturas de ${mesReferencia.rotulo} · ciclo fechado`}
                    titulo="Facturas"
                >
                    <SeletorMes rota="/facturas" mesReferencia={mesReferencia} extra={filtros} semVoltar />
                    <SecondaryButton
                        type="button"
                        onClick={abrirNova}
                        disabled={leiturasDisponiveis.length === 0}
                        title={leiturasDisponiveis.length === 0 ? "Sem leituras confirmadas por facturar" : undefined}
                        className="min-h-[48px]"
                    >
                        <Plus className="h-4 w-4" aria-hidden="true" />
                        Factura avulsa
                    </SecondaryButton>
                </CabecalhoLista>

                {!eActual && (
                    <AvisoMesFechado href="/facturas" rotuloVoltar={`Voltar a ${mesCiclo}`}>
                        A ver as facturas emitidas em <strong>{mesReferencia.rotulo}</strong>. Pagamentos posteriores já estão incluídos.
                    </AvisoMesFechado>
                )}

                {mostrarFacturarMes && (
                    <AnimatedPanel className="flex flex-wrap items-center gap-[18px] px-6 py-[22px]">
                        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-md bg-cyan-100 text-brand dark:bg-[rgba(0,89,255,0.18)] dark:text-cyan-300">
                            <FileStack className="h-5 w-5" aria-hidden="true" />
                        </span>
                        <div className="flex min-w-0 flex-[1_1_320px] flex-col gap-1">
                            <strong className="text-[17px] text-ink dark:text-[#F2F5FB]">Facturar {mesCiclo}</strong>
                            <span className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                                {prontasCiclo > 0 ? (
                                    <>
                                        <strong className="text-ink dark:text-[#F2F5FB]">{prontasCiclo}</strong> {prontasCiclo === 1 ? "leitura confirmada pronta" : "leituras confirmadas prontas"} a facturar.
                                    </>
                                ) : (
                                    <>
                                        Abre quando as leituras estiverem confirmadas. Agora:{" "}
                                        <strong className="text-ink dark:text-[#F2F5FB]">
                                            {prontasCiclo} de {ciclo?.clientes ?? 0}
                                        </strong>{" "}
                                        prontas a facturar.
                                    </>
                                )}
                            </span>
                        </div>
                        <PrimaryButton type="button" onClick={abrirLote} disabled={prontasCiclo === 0} className="min-h-[48px] px-[22px]">
                            <FileStack className="h-[18px] w-[18px]" aria-hidden="true" />
                            Facturar {prontasCiclo} {prontasCiclo === 1 ? "leitura" : "leituras"}
                        </PrimaryButton>
                    </AnimatedPanel>
                )}

                <DataTable
                    rota="/facturas"
                    filtros={filtros}
                    padroes={padroes}
                    paginador={facturas}
                    colunas={colunas}
                    cartao={cartaoFactura}
                    detalhe={detalheFactura}
                    aoClicar={(factura) => router.visit(`/facturas/${factura.numero_factura}`)}
                    placeholder="Cliente ou nº de factura"
                    filtrosConfig={filtrosConfig}
                    accoes={accoesFactura}
                    rotuloAccoes={(factura) => `Mais acções sobre ${factura.numero_factura}`}
                    selecao={selecao}
                    abas={<AbasEstado abas={abasLista} activa={separador} onEscolher={escolherSeparador} rotulo="Estado das facturas" />}
                    rodape={
                        <span className="flex flex-wrap items-center gap-x-4 gap-y-1">
                            <span>Seleccione facturas para imprimir em A4 ou 3 por folha.</span>
                            {separador !== "todos" && !semResultados && (
                                <a href={urlImprimirFiltradas()} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 font-semibold text-cyan-700 hover:text-cyan-800 dark:text-cyan-400">
                                    <Printer className="h-4 w-4" aria-hidden="true" />
                                    Imprimir todas desta lista
                                </a>
                            )}
                            <button type="button" onClick={() => setResumoAberto((v) => !v)} className="font-semibold text-cyan-700 hover:text-cyan-800 dark:text-cyan-400">
                                {resumoAberto ? "Esconder resumo por mês" : "Resumo por mês"}
                            </button>
                        </span>
                    }
                    vazio={
                        eActual && separador !== "paga"
                            ? {
                                  ilustracao: "factura",
                                  titulo: totais.numeroFacturas === 0 ? `Ainda não há facturas de ${mesCiclo}` : "Nenhuma factura nesta lista",
                                  mensagem: totais.numeroFacturas === 0 ? `As facturas de ${mesCiclo} são emitidas no fim do mês, depois das leituras confirmadas.` : "Não há facturas neste estado.",
                                  mensagemFiltrada: "Nenhuma factura encontrada para os filtros seleccionados.",
                                  extra: (
                                      <Link href="/leituras" className="inline-flex min-h-[44px] items-center gap-2 rounded-md border border-[#DDE2EE] bg-white px-[18px] text-sm font-bold text-cyan-700 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-cyan-400">
                                          Ver leituras
                                      </Link>
                                  ),
                              }
                            : {
                                  ilustracao: "factura",
                                  titulo: "Nenhuma factura nesta lista",
                                  mensagem: "Não há facturas neste estado.",
                                  mensagemFiltrada: "Nenhuma factura encontrada para os filtros seleccionados.",
                              }
                    }
                />

                {resumoAberto && (
                    <AnimatedPanel className="overflow-hidden">
                        <button
                            type="button"
                            onClick={() => setResumoAberto((prev) => !prev)}
                            className="flex w-full items-center justify-between gap-3 border-b border-slate-200 px-6 py-5 text-left transition hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800/40"
                            aria-expanded={resumoAberto}
                        >
                            <div>
                                <h3 className="flex items-center gap-2 text-lg font-semibold text-ink dark:text-white">
                                    <BarChart3 className="h-5 w-5 text-cyan-700 dark:text-cyan-300" aria-hidden="true" />
                                    Resumo e comparação mensal
                                </h3>
                                <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                                    Facturação agrupada por mês — evita confundir clientes com facturas em vários
                                    períodos.
                                </p>
                            </div>
                            <ChevronDown
                                className={cn(
                                    "h-5 w-5 shrink-0 text-slate-400 transition-transform",
                                    resumoAberto && "rotate-180",
                                )}
                                aria-hidden="true"
                            />
                        </button>
                        <AnimatePresence initial={false}>
                            {resumoAberto && (
                                <motion.div
                                    initial={{ height: 0, opacity: 0 }}
                                    animate={{ height: "auto", opacity: 1 }}
                                    exit={{ height: 0, opacity: 0 }}
                                    transition={{ duration: 0.2 }}
                                    className="overflow-hidden"
                                >
                        <div className="overflow-x-auto">
                            <table className="w-full min-w-[720px] text-left text-sm">
                                <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-400">
                                    <tr>
                                        <th className="px-6 py-3">Período</th>
                                        <th className="px-6 py-3 text-right">Facturas</th>
                                        <th className="px-6 py-3 text-right">Total (MT)</th>
                                        <th className="px-6 py-3 text-right">Recebido (MT)</th>
                                        <th className="px-6 py-3 text-right">Em aberto (MT)</th>
                                        <th className="px-6 py-3 text-right">Vs. mês anterior</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                                    {resumoMensal.map((grupo) => (
                                        <tr
                                            key={`${grupo.mes}/${grupo.ano}`}
                                            onClick={() => filtrarPorMes(grupo.mes, grupo.ano)}
                                            title={`Filtrar a lista por ${meses[grupo.mes - 1]}/${grupo.ano}`}
                                            className="cursor-pointer transition hover:bg-slate-50 dark:hover:bg-slate-800/40"
                                        >
                                            <td className="px-6 py-3 font-semibold text-ink dark:text-white">
                                                {meses[grupo.mes - 1]}/{grupo.ano}
                                            </td>
                                            <td className="px-6 py-3 text-right text-slate-700 dark:text-slate-300">
                                                {grupo.quantidade}
                                            </td>
                                            <td className="px-6 py-3 text-right font-medium text-ink dark:text-white">
                                                {formatNumero(grupo.total)}
                                            </td>
                                            <td className="px-6 py-3 text-right text-emerald-600 dark:text-emerald-400">
                                                {formatNumero(grupo.recebido)}
                                            </td>
                                            <td className="px-6 py-3 text-right text-amber-600 dark:text-amber-400">
                                                {formatNumero(grupo.em_aberto)}
                                            </td>
                                            <td className="px-6 py-3 text-right">
                                                {grupo.variacao === null ? (
                                                    <span className="text-slate-400 dark:text-slate-500">—</span>
                                                ) : (
                                                    <span
                                                        className={cn(
                                                            "inline-flex items-center gap-1 font-medium",
                                                            grupo.variacao >= 0
                                                                ? "text-emerald-600 dark:text-emerald-400"
                                                                : "text-rose-600 dark:text-rose-400",
                                                        )}
                                                    >
                                                        {grupo.variacao >= 0 ? (
                                                            <TrendingUp className="h-3.5 w-3.5" aria-hidden="true" />
                                                        ) : (
                                                            <TrendingDown className="h-3.5 w-3.5" aria-hidden="true" />
                                                        )}
                                                        {formatNumero(Math.abs(grupo.variacao), 1)}%
                                                    </span>
                                                )}
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                                </motion.div>
                            )}
                        </AnimatePresence>
                    </AnimatedPanel>

                )}
            </div>

            <Modal
                show={showModal && !editando}
                onClose={() => setShowModal(false)}
                title="Emitir factura"
                maxWidth="lg"
            >
                <form onSubmit={submitNovaFactura} className="space-y-4">
                    {leiturasDisponiveis.length > 0 ? (
                        <div>
                            <InputLabel htmlFor="leitura_id" value="Leitura confirmada por facturar" />
                            <div className="mt-1">
                                <ListaPesquisavel
                                    itens={leiturasDisponiveis}
                                    valorSeleccionado={leituraSelecionada}
                                    onSeleccionar={(leitura) => setLeituraSelecionada(leitura.id)}
                                    obterId={(leitura) => leitura.id}
                                    obterOrdenacao={(leitura) => leitura.cliente?.nome ?? "Cliente removido"}
                                    obterTexto={(leitura) => leitura.cliente?.nome ?? "Cliente removido"}
                                    placeholder="Pesquisar cliente..."
                                    vazioTexto="Nenhuma leitura encontrada."
                                    renderItem={(leitura) => (
                                        <>
                                            <div className="min-w-0">
                                                <p className="truncate font-medium text-ink dark:text-white">
                                                    {leitura.cliente?.nome ?? "Cliente removido"}
                                                </p>
                                                <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                                                    {meses[leitura.mes - 1]}/{leitura.ano}
                                                </p>
                                            </div>
                                            <span className="shrink-0 text-xs font-semibold text-cyan-700 dark:text-cyan-300">
                                                {formatVolume(consumoLeitura(leitura))}
                                            </span>
                                        </>
                                    )}
                                />
                            </div>
                            <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                                O valor é calculado automaticamente a partir da tarifa do cliente; a
                                dívida anterior aparece na factura só como informação (não se soma ao total).
                            </p>
                        </div>
                    ) : (
                        <p className="text-sm text-slate-500 dark:text-slate-400">
                            Não há leituras confirmadas por facturar. Confirme uma leitura na página de
                            Leituras primeiro.
                        </p>
                    )}

                    <div className="flex justify-end gap-3 pt-2">
                        <SecondaryButton type="button" onClick={() => setShowModal(false)}>
                            Cancelar
                        </SecondaryButton>
                        <PrimaryButton type="submit" disabled={leiturasDisponiveis.length === 0}>
                            Emitir factura
                        </PrimaryButton>
                    </div>
                </form>
            </Modal>

            <Modal
                show={showModal && Boolean(editando)}
                onClose={() => setShowModal(false)}
                title={editando ? `Editar factura ${editando.numero_factura}` : ""}
                description={editando ? `${editando.cliente?.nome ?? ""} · motivo obrigatório, fica no histórico` : undefined}
                variante="painel"
            >
                {editando && (
                    <form onSubmit={submitEdicao} className="space-y-4">
                        {editandoInicial && <div><InputLabel htmlFor="valor_consumo" value="Valor da factura inicial" /><TextInput id="valor_consumo" type="number" min="0" step="0.01" value={form.data.valor_consumo} onChange={(event) => form.setData("valor_consumo", event.target.value)} className="mt-1 block w-full" /><p className="mt-1 text-xs text-slate-500">Só editável antes de existir uma leitura registada para este cliente.</p></div>}
                        <div hidden={editandoInicial} className="rounded-md border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-600 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-300">
                            Valor do consumo: <strong>{formatMoney(editando.valor_consumo)}</strong> (calculado
                            a partir da leitura — não editável directamente).
                        </div>

                        <div className="grid gap-4 sm:grid-cols-2">
                            {editando.divida_anterior_incluida && (
                            <div>
                                <InputLabel htmlFor="divida_anterior" value="Dívida anterior (factura antiga)" />
                                <TextInput
                                    id="divida_anterior"
                                    type="number"
                                    min="0"
                                    step="0.01"
                                    value={form.data.divida_anterior}
                                    onChange={(event) => form.setData("divida_anterior", event.target.value)}
                                    className="mt-1 block w-full"
                                />
                            </div>
                            )}
                            <div>
                                <InputLabel htmlFor="multa" value="Multa" />
                                <TextInput
                                    id="multa"
                                    type="number"
                                    min="0"
                                    step="0.01"
                                    value={form.data.multa}
                                    onChange={(event) => form.setData("multa", event.target.value)}
                                    className="mt-1 block w-full"
                                />
                            </div>
                        </div>

                        <div className="rounded-md border border-cyan-200 bg-cyan-50 px-4 py-3 text-sm font-semibold text-cyan-900 dark:border-cyan-900 dark:bg-cyan-950/40 dark:text-cyan-100">
                            Novo total a pagar:{" "}
                            {formatMoney(
                                Number(editandoInicial ? form.data.valor_consumo : editando.valor_consumo) +
                                    (editando.divida_anterior_incluida ? Number(form.data.divida_anterior) || 0 : 0) +
                                    (Number(form.data.multa) || 0),
                            )}
                        </div>

                        <div className="flex justify-end gap-3 pt-2">
                            <SecondaryButton type="button" onClick={() => setShowModal(false)}>
                                Cancelar
                            </SecondaryButton>
                            <PrimaryButton type="submit" disabled={form.processing}>
                                Guardar alterações
                            </PrimaryButton>
                        </div>
                    </form>
                )}
            </Modal>

            <Modal show={showLoteModal} onClose={() => setShowLoteModal(false)} title="Facturar mês" maxWidth="md">
                <form onSubmit={submitLote} className="space-y-4">
                    {periodosParaLote.length > 0 ? (
                        <div>
                            <InputLabel htmlFor="periodoLote" value="Período a facturar" />
                            <select
                                id="periodoLote"
                                value={periodoLote}
                                onChange={(event) => selecionarPeriodoLote(event.target.value)}
                                className="mt-1 block w-full rounded-md border-slate-300 bg-white text-base text-ink sm:text-sm shadow-sm focus:border-cyan-500 focus:ring-cyan-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                            >
                                {periodosParaLote.map(([chave, periodo]) => (
                                    <option key={chave} value={chave}>
                                        {meses[periodo.mes - 1]}/{periodo.ano} — {periodo.quantidade} leitura(s)
                                        confirmada(s)
                                    </option>
                                ))}
                            </select>
                            <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                                Gera uma factura para cada leitura confirmada e ainda por facturar desse
                                período, de uma só vez.
                            </p>
                        </div>
                    ) : (
                        <p className="text-sm text-slate-500 dark:text-slate-400">
                            Não há leituras confirmadas por facturar em nenhum período.
                        </p>
                    )}

                    <div className="flex justify-end gap-3 pt-2">
                        <SecondaryButton type="button" onClick={() => setShowLoteModal(false)}>
                            Cancelar
                        </SecondaryButton>
                        <PrimaryButton type="submit" disabled={loteForm.processing || periodosParaLote.length === 0}>
                            Emitir facturas do mês
                        </PrimaryButton>
                    </div>
                </form>
            </Modal>

            <Modal show={Boolean(paraAnular)} onClose={() => setParaAnular(null)} title="Anular factura" maxWidth="md">
                {paraAnular && (
                    <form onSubmit={confirmarAnulacao} className="space-y-4">
                        <p className="text-sm text-slate-600 dark:text-slate-300">
                            Anular a factura <strong>{paraAnular.numero_factura}</strong> (
                            {paraAnular.cliente?.nome ?? "cliente removido"})? Fica marcada como anulada, não é
                            apagada, e a leitura associada também será anulada para não voltar a ser facturada.
                        </p>
                        <div>
                            <InputLabel htmlFor="motivo_anulacao" value="Motivo da anulação" />
                            <Textarea
                                id="motivo_anulacao"
                                required
                                rows={3}
                                value={anularForm.data.motivo_anulacao}
                                onChange={(event) => anularForm.setData("motivo_anulacao", event.target.value)}
                                className="mt-1 block w-full"
                                placeholder="Ex.: factura duplicada, leitura registada por engano..."
                            />
                            <InputError message={anularForm.errors.motivo_anulacao} className="mt-1" />
                        </div>
                        <div className="flex justify-end gap-3 pt-2">
                            <SecondaryButton type="button" onClick={() => setParaAnular(null)}>
                                Cancelar
                            </SecondaryButton>
                            <FuseDanger label="Anular factura" doneLabel="A anular…" disabled={anularForm.processing || !anularForm.data.motivo_anulacao.trim()} onCommit={() => confirmarAnulacao()} />
                        </div>
                    </form>
                )}
            </Modal>

            <Modal
                show={Boolean(comparacao)}
                onClose={() => setComparacao(null)}
                title="Comparação de facturas"
                maxWidth="xl"
            >
                {comparacao && (
                    <div className="space-y-5">
                        <p className="text-sm text-slate-500 dark:text-slate-400">
                            {comparacao.actual.cliente?.nome ?? "Cliente removido"}
                        </p>

                        {comparacao.anterior ? (
                            <>
                                <div className="grid grid-cols-2 gap-4">
                                    {[
                                        { titulo: "Período anterior", factura: comparacao.anterior },
                                        { titulo: "Período actual", factura: comparacao.actual },
                                    ].map(({ titulo, factura }) => (
                                        <div
                                            key={titulo}
                                            className="rounded-md border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950"
                                        >
                                            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                                                {titulo}
                                            </p>
                                            <p className="mt-1 text-sm font-semibold text-ink dark:text-white">
                                                {meses[factura.mes - 1]}/{factura.ano}
                                            </p>
                                            <dl className="mt-3 space-y-2 text-sm">
                                                <div className="flex justify-between">
                                                    <dt className="text-slate-500 dark:text-slate-400">Valor consumo</dt>
                                                    <dd className="font-medium text-slate-800 dark:text-slate-200">
                                                        {formatMoney(factura.valor_consumo)}
                                                    </dd>
                                                </div>
                                                <div className="flex justify-between">
                                                    <dt className="text-slate-500 dark:text-slate-400">Multa</dt>
                                                    <dd className="font-medium text-slate-800 dark:text-slate-200">
                                                        {formatMoney(factura.multa)}
                                                    </dd>
                                                </div>
                                                <div className="flex justify-between border-t border-slate-200 pt-2 dark:border-slate-800">
                                                    <dt className="font-semibold text-slate-700 dark:text-slate-300">
                                                        Total
                                                    </dt>
                                                    <dd className="font-bold text-ink dark:text-white">
                                                        {formatMoney(factura.total_pagar)}
                                                    </dd>
                                                </div>
                                            </dl>
                                        </div>
                                    ))}
                                </div>

                                {(() => {
                                    const deltaTotal = Number(comparacao.actual.total_pagar) - Number(comparacao.anterior.total_pagar);
                                    const pctTotal =
                                        Number(comparacao.anterior.total_pagar) > 0
                                            ? (deltaTotal / Number(comparacao.anterior.total_pagar)) * 100
                                            : 0;
                                    const subiu = deltaTotal > 0;

                                    return (
                                        <div
                                            className={cn(
                                                "flex items-center gap-3 rounded-md border p-4",
                                                subiu
                                                    ? "border-rose-200 bg-rose-50 dark:border-rose-900 dark:bg-rose-950/40"
                                                    : "border-emerald-200 bg-emerald-50 dark:border-emerald-900 dark:bg-emerald-950/40",
                                            )}
                                        >
                                            {subiu ? (
                                                <TrendingUp
                                                    className="h-5 w-5 shrink-0 text-rose-600 dark:text-rose-400"
                                                    aria-hidden="true"
                                                />
                                            ) : (
                                                <TrendingDown
                                                    className="h-5 w-5 shrink-0 text-emerald-600 dark:text-emerald-400"
                                                    aria-hidden="true"
                                                />
                                            )}
                                            <p
                                                className={cn(
                                                    "text-sm font-medium",
                                                    subiu
                                                        ? "text-rose-800 dark:text-rose-200"
                                                        : "text-emerald-800 dark:text-emerald-200",
                                                )}
                                            >
                                                O total a pagar {subiu ? "subiu" : "desceu"}{" "}
                                                {formatNumero(Math.abs(pctTotal), 1)}% ({formatMoney(Math.abs(deltaTotal))})
                                                face ao período anterior.
                                            </p>
                                        </div>
                                    );
                                })()}
                            </>
                        ) : (
                            <p className="text-sm text-slate-500 dark:text-slate-400">
                                Este cliente ainda não tem uma factura anterior para comparação.
                            </p>
                        )}
                    </div>
                )}
            </Modal>

            <ConfirmDialog
                show={Boolean(facturaParaPagar)}
                onClose={() => setFacturaParaPagar(null)}
                onConfirm={irParaRegistarPagamento}
                title="Factura emitida"
                tone="primary"
                confirmLabel="Registar pagamento"
                cancelLabel="Agora não"
                description={
                    facturaParaPagar
                        ? `Factura ${facturaParaPagar.numero_factura} emitida (${formatMoney(facturaParaPagar.total_pagar)}). Deseja efectuar o pagamento agora?`
                        : ""
                }
            />

            {pdfAlvo && (
                <div style={{ position: "fixed", top: 0, left: "-10000px", zIndex: -1 }} aria-hidden="true">
                    <div ref={pdfRef}>
                        <FacturaA4
                            factura={pdfAlvo.factura}
                            primeiraLeitura={pdfAlvo.primeiraLeitura}
                            consumoAnterior={pdfAlvo.consumoAnterior}
                            qrUrl={pdfAlvo.qrUrl}
                        />
                    </div>
                </div>
            )}
        </AdminLayout>
    );
}
