<?php

/*
 * Novidades do sistema. Cada entrada aparece UMA vez a cada utilizador, na
 * primeira página que abre depois da actualização.
 *
 * Para anunciar uma actualização: acrescente uma entrada NO FIM da lista com
 * um 'id' novo e único. A mais recente é a que se mostra; quem já viu o 'id'
 * não volta a vê-la. Cada novidade pode limitar-se a certos papéis com 'roles'
 * (sem 'roles' = para todos); se nenhuma servir ao utilizador, nada aparece.
 *
 * Com 'guiada' => true mostra um passo de cada vez (Anterior/Seguinte) em vez
 * da lista; 'accao' => ['rotulo' => ..., 'href' => ...] acrescenta no fim um
 * botão que leva à página onde se faz o que foi explicado.
 */

return [
    [
        'id' => '2026-10-01-emails-automaticos',
        'data' => '2026-10-01',
        'titulo' => 'Email reservado a acessos e senhas',
        'resumo' => 'O email do sistema é usado para links de definição de senha para contas novas, verificação e reposição de senha.',
        'novidades' => [
            [
                'titulo' => 'Senha inicial de novos utilizadores',
                'texto' => 'Quando o developer cria uma conta, o utilizador recebe um link pessoal para definir a senha. A senha não é enviada em texto simples.',
                'roles' => ['administrador', 'gestor', 'tecnico'],
            ],
            [
                'titulo' => 'Histórico de emails de autenticação',
                'texto' => 'Consulte os envios de códigos de verificação e links de senha, incluindo falhas.',
                'roles' => ['administrador', 'gestor'],
            ],
            [
                'titulo' => 'Reposição de senha',
                'texto' => 'O utilizador recebe um link seguro por email e define uma nova senha sem receber uma senha em texto simples.',
                'roles' => ['administrador', 'gestor', 'caixa'],
            ],
            [
                'titulo' => 'Notificações do sistema',
                'texto' => 'Os alertas para a equipa têm agora página própria, com pesquisa e filtro por urgência, separados dos códigos de autenticação.',
                'roles' => ['administrador', 'gestor'],
            ],
            [
                'titulo' => 'Pagamentos, crédito e fecho de caixa',
                'texto' => 'Pague várias facturas do mesmo cliente com um só recibo, guarde adiantamentos como crédito e compare o dinheiro contado no fecho de caixa.',
                'roles' => ['administrador', 'gestor', 'caixa'],
            ],
            [
                'titulo' => 'Indicadores por mês',
                'texto' => 'Escolha o mês e o ano em Facturas, Pagamentos e Leituras. A página KPIs reúne a análise completa da cobrança.',
                'roles' => ['administrador', 'gestor'],
            ],
        ],
    ],
    [
        'id' => '2026-11-04-multas-mensais-recuperaveis',
        'data' => '2026-11-04',
        'titulo' => 'Gestão mensal de multas',
        'resumo' => 'Consulte os meses com multas activas ou isentas, desactive multas por mês e reponha valores dispensados.',
        'novidades' => [
            [
                'titulo' => 'Onde encontrar',
                'texto' => 'Aceda a Tarifas > Multas por mês. Esta opção está disponível apenas para administradores.',
                'roles' => ['administrador'],
            ],
            [
                'titulo' => 'Ver o estado de cada mês',
                'texto' => 'Escolha o ano nas setas. Verde indica Sem multa e âmbar indica Multa activa. Cada mês mostra também quantas multas podem ser recuperadas e o respectivo valor.',
                'roles' => ['administrador'],
            ],
            [
                'titulo' => 'Desactivar ou reactivar multas',
                'texto' => 'Use a acção no cartão do mês e confirme. Ao desactivar, os valores de multas em aberto ficam guardados para poderem ser repostos.',
                'roles' => ['administrador'],
            ],
            [
                'titulo' => 'Repor multas dispensadas',
                'texto' => 'Quando um mês tiver valores recuperáveis, seleccione Repor multas e confirme. Os valores voltam às facturas, o estado é recalculado conforme os pagamentos e as multas do mês são reactivadas. Valores já pagos não mudam.',
                'roles' => ['administrador'],
            ],
            [
                'titulo' => 'Prazo de pagamento',
                'texto' => 'As facturas emitidas entre os dias 20 e 29 vencem no dia 10 do mês seguinte. As multas só se aplicam depois do vencimento, excepto nos meses desactivados.',
                'roles' => ['administrador'],
            ],
        ],
    ],
    [
        'id' => '2026-12-10-divida-inicial',
        'data' => '2026-12-10',
        'titulo' => 'Dívida inicial dos clientes',
        'resumo' => 'Registe o que cada cliente já devia antes de entrar no sistema. Siga os passos.',
        'guiada' => true,
        'accao' => ['rotulo' => 'Abrir Dívidas iniciais', 'href' => '/clientes/dividas-iniciais'],
        'novidades' => [
            [
                'titulo' => 'Para que serve',
                'texto' => 'A dívida que o cliente trazia de antes fica numa factura própria, "Dívida inicial". Conta logo no valor que o cliente deve, pode ser paga na Caixa e aparece como dívida anterior na próxima factura. Não conta como facturação do mês nos indicadores.',
                'roles' => ['administrador'],
            ],
            [
                'titulo' => 'Um cliente de cada vez',
                'texto' => 'Abra a ficha do cliente. No cartão Situação, carregue em "Registar dívida inicial", escreva o valor em MT e guarde.',
                'roles' => ['administrador'],
            ],
            [
                'titulo' => 'Muitos clientes de uma vez',
                'texto' => 'Em Clientes, carregue em "Dívidas iniciais". Abre uma lista como a da Cobrança: escreva o valor ao lado de cada cliente que deve e carregue Enter para passar ao seguinte. Use a pesquisa e o filtro por zona para ir mais rápido.',
                'roles' => ['administrador'],
            ],
            [
                'titulo' => 'Conferir e gravar',
                'texto' => 'A barra em baixo mostra quantas alterações faltam gravar. Carregue em "Gravar": aparece um resumo com as dívidas novas, as corrigidas, as removidas e o total. Confirme para gravar todas de uma vez. Se já tem tudo numa folha, use "Importar Excel" no mesmo ecrã.',
                'roles' => ['administrador'],
            ],
            [
                'titulo' => 'Corrigir ou remover',
                'texto' => 'Na ficha do cliente, use "Corrigir dívida inicial". Para remover, ponha 0. Depois de o cliente pagar alguma parte, o valor fica bloqueado.',
                'roles' => ['administrador'],
            ],
            [
                'titulo' => 'Prazo',
                'texto' => 'A dívida inicial vence no dia 10 do mês seguinte, como as outras facturas. Se não for paga até lá, aplica-se a multa normal na facturação seguinte.',
                'roles' => ['administrador'],
            ],
        ],
    ],
];
