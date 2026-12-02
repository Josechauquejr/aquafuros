import { useLayoutEffect, useRef, useState } from "react";

/**
 * Mostra folhas A4 (210mm) sempre no tamanho real e reduz só a VISTA quando
 * o ecrã é mais estreito (telemóvel, tablet) — o conteúdo nunca é espremido
 * nem reorganizado. Na impressão e no PDF a redução é ignorada.
 */
export default function FolhasAjustadas({ children, className = "" }) {
    const exteriorRef = useRef(null);
    const interiorRef = useRef(null);
    const [vista, setVista] = useState({ escala: 1, altura: undefined });

    useLayoutEffect(() => {
        const exterior = exteriorRef.current;
        const interior = interiorRef.current;
        if (!exterior || !interior) return undefined;

        const medir = () => {
            const disponivel = exterior.clientWidth;
            const largura = interior.offsetWidth;
            if (!disponivel || !largura) return;
            const escala = Math.min(1, disponivel / largura);
            const altura = escala < 1 ? interior.offsetHeight * escala : undefined;
            setVista((anterior) => (anterior.escala === escala && anterior.altura === altura ? anterior : { escala, altura }));
        };

        medir();
        const observer = new ResizeObserver(medir);
        observer.observe(exterior);
        observer.observe(interior);
        return () => observer.disconnect();
    }, []);

    const reduzida = vista.escala < 1;

    return (
        <div
            ref={exteriorRef}
            className="w-full overflow-hidden print:!h-auto print:overflow-visible"
            style={reduzida ? { height: vista.altura } : undefined}
        >
            <div
                ref={interiorRef}
                data-folhas-escaladas=""
                className={`mx-auto w-[210mm] origin-top-left print:w-full print:!transform-none ${className}`}
                style={reduzida ? { transform: `scale(${vista.escala})` } : undefined}
            >
                {children}
            </div>
        </div>
    );
}
