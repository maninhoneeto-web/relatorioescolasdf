import { AppSettings, DiagramEdge, DiagramNode, ReportSection } from '../types';

export const INITIAL_PHOTO_CATEGORIES: string[] = [
  'Fachada da unidade escolar',
  'Ambientes internos',
  'Sala de monitoramento',
  'Câmeras instaladas',
  'Equipamentos de gravação',
  'Infraestrutura de rede',
  'Cabeamento estruturado',
  'Switches e equipamentos de comunicação',
  'Racks e equipamentos',
  'Configuração e integração',
  'Testes de funcionamento',
  'Resultado final',
  'Outros registros',
];

export const TECHNICAL_ACTIVITIES_CATALOG: { key: string; title: string; guidance: string }[] = [
  {
    key: 'infra_survey',
    title: 'Levantamento da infraestrutura existente',
    guidance: 'Registrar condições físicas, pontos elétricos, tubulações e estrutura lógica pré-existente confirmada em campo.',
  },
  {
    key: 'camera_check',
    title: 'Verificação das câmeras',
    guidance: 'Descrever quantitativo verificado, posicionamento, estado físico e funcionamento ótico constatado.',
  },
  {
    key: 'network_analysis',
    title: 'Análise da infraestrutura de rede',
    guidance: 'Documentar topologia observada, enlaces, disponibilidade de portas e segmentação lógica confirmada.',
  },
  {
    key: 'equipment_check',
    title: 'Verificação dos equipamentos',
    guidance: 'Listar gravadores (NVR/DVR), fontes, nobreaks e ativos inspecionados (sem armazenar senhas).',
  },
  {
    key: 'comm_points',
    title: 'Identificação dos pontos de comunicação',
    guidance: 'Identificar racks, patch panels, caixas de passagem e pontos de interligação validados.',
  },
  {
    key: 'ip_config',
    title: 'Configuração de endereçamento IP',
    guidance: 'Registrar faixa lógica ou critérios de endereçamento aplicados (nunca inserir senhas ou credenciais).',
  },
  {
    key: 'net_equip_config',
    title: 'Configuração dos equipamentos de rede',
    guidance: 'Descrever ajustes de VLAN, roteamento ou QoS efetivamente executados e validados.',
  },
  {
    key: 'cabling_org',
    title: 'Organização do cabeamento',
    guidance: 'Registrar identificação, acomodação em canaletas/racks e certificação realizada.',
  },
  {
    key: 'connectivity_check',
    title: 'Verificação de conectividade',
    guidance: 'Anotar testes de enlace, latência e estabilidade de link confirmados pelo responsável técnico.',
  },
  {
    key: 'system_integration',
    title: 'Integração dos sistemas',
    guidance: 'Detalhar os procedimentos de vinculação do sistema local à arquitetura do Projeto DF360.',
  },
  {
    key: 'stream_tests',
    title: 'Testes de transmissão de imagens',
    guidance: 'Registrar resultados observados nos testes de fluxo de vídeo e taxa de quadros.',
  },
  {
    key: 'view_tests',
    title: 'Testes de visualização',
    guidance: 'Confirmar a exibição das câmeras selecionadas nos terminais de monitoramento autorizados.',
  },
  {
    key: 'ciade_comm_check',
    title: 'Verificação da comunicação com o CIADE',
    guidance: 'Registrar somente quando a recepção de imagens pelo CIADE for tecnicamente confirmada.',
  },
  {
    key: 'operational_validation',
    title: 'Validação operacional',
    guidance: 'Consolidação dos critérios de aceite técnico verificados na unidade escolar.',
  },
  {
    key: 'incidents_log',
    title: 'Registro de ocorrências',
    guidance: 'Descrever intercorrências, restrições físicas ou anomalias identificadas durante o atendimento.',
  },
  {
    key: 'pending_items',
    title: 'Pendências identificadas',
    guidance: 'Listar itens pendentes de adequação, manutenção ou ação complementar.',
  },
  {
    key: 'technical_recommendations',
    title: 'Recomendações técnicas',
    guidance: 'Sugerir melhorias de infraestrutura, redundância elétrica ou expansão futura.',
  },
];

export const DEFAULT_SETTINGS: AppSettings = {
  reportName: 'RELATÓRIO 360 DF',
  projectTitle: 'Projeto DF360 – Integração do Videomonitoramento Escolar ao CIADE',
  subtitle: 'GESTÃO, DOCUMENTAÇÃO E RELATÓRIOS TÉCNICOS',
  responsibleBody: 'Coordenação Técnica de Documentação – Projeto DF360',
  defaultTechnicalLead: '',
  executionPeriod: '',
  defaultRegion: 'Recanto das Emas – DF',
  primaryColor: '#0B1E36',
  secondaryColor: '#1D5FD6',
  headerText: 'RELATÓRIO 360 DF · Projeto DF360 – Integração ao CIADE',
  footerText: 'Documentação Técnica Institucional · Uso Restrito',
  coverTemplate: 'executivo',
  photoGridTemplate: '2',
  pageFormat: 'a4',
  pageOrientation: 'portrait',
};

export function buildDefaultReportSections(schoolSummaryHtml?: string): ReportSection[] {
  const uid = (n: number) => `sec-${Date.now()}-${n}-${Math.random().toString(36).slice(2, 6)}`;
  return [
    {
      id: uid(1),
      title: '1. IDENTIFICAÇÃO E OBJETIVO DO LAUDO',
      layoutType: 'text',
      pageBreakBefore: false,
      contentHtml:
        (schoolSummaryHtml || '') +
        '<p>O presente Laudo Técnico tem como objetivo apresentar de forma clara e fundamentada os serviços e verificações técnicas realizados no sistema de videomonitoramento, bem como detalhar os <strong>travamentos e impedimentos técnicos atualmente identificados</strong> que impossibilitam a conclusão da integração ao <strong>CIADE – Polícia Militar do Distrito Federal (Projeto DF360)</strong>, indicando as providências necessárias para sua resolução.</p>',
    },
    {
      id: uid(2),
      title: '2. O QUE FOI EXECUTADO E VERIFICADO',
      layoutType: 'text',
      pageBreakBefore: false,
      contentHtml:
        '<p>Descreva abaixo os procedimentos, vistorias, configurações e testes efetivamente realizados em campo:</p><ul><li>Vistoria da infraestrutura local, racks, switches, gravadores (NVR/DVR) e câmeras instaladas.</li><li>Verificação de conectividade local e testes de acesso/transmissão realizados.</li><li>Ajustes executados pela equipe técnica até o momento.</li></ul><p><em>Edite livremente este conteúdo inserindo os detalhes reais constatados na unidade.</em></p>',
    },
    {
      id: uid(3),
      title: '3. TRAVAMENTOS E IMPEDIMENTOS À INTEGRAÇÃO (CIADE)',
      layoutType: 'text',
      pageBreakBefore: false,
      contentHtml:
        '<p>Relacione os fatores técnicos que estão causando travamentos ou impedindo a comunicação/transmissão contínua com o CIADE:</p><table><thead><tr><th>Item / Ponto Crítico</th><th>Descrição do Travamento / Falha</th><th>Impacto na Integração</th></tr></thead><tbody><tr><td>Exemplo: Link / Conectividade</td><td>Descrever o gargalo, bloqueio ou instabilidade observada</td><td>Impede transmissão estável ao CIADE</td></tr><tr><td>Exemplo: Equipamento / Rede</td><td>Descrever limitação de NVR, switch, porta ou energia</td><td>Travamento na disponibilização das imagens</td></tr></tbody></table>',
    },
    {
      id: uid(4),
      title: '4. O QUE PRECISA SER FEITO PARA RESOLVER',
      layoutType: 'text',
      pageBreakBefore: false,
      contentHtml:
        '<p>Providências técnicas e operacionais necessárias para sanar os travamentos e viabilizar a integração completa:</p><ol><li><strong>Ação corretiva 1:</strong> Descrever o ajuste de rede, link, firewall ou infraestrutura necessário.</li><li><strong>Ação corretiva 2:</strong> Descrever substituição, manutenção ou reconfiguração de equipamento requerida.</li><li><strong>Validação pós-correção:</strong> Novo teste conjunto de transmissão e visualização com o CIADE após conclusão das pendências.</li></ol>',
    },
    {
      id: uid(5),
      title: '5. REGISTRO FOTOGRÁFICO',
      layoutType: 'photo_grid',
      photoLayout: '2',
      photoEntries: [],
      pageBreakBefore: true,
      contentHtml:
        '<p>Evidências fotográficas das condições encontradas, equipamentos, infraestrutura e pontos de travamento identificados.</p>',
    },
    {
      id: uid(6),
      title: '6. CONCLUSÃO TÉCNICA',
      layoutType: 'text',
      pageBreakBefore: false,
      contentHtml:
        '<p>Síntese conclusiva sobre a situação atual do sistema e encaminhamento recomendado para destravamento e homologação da integração ao CIADE.</p>',
    },
  ];
}

export const DEFAULT_CIADE_DIAGRAM_NODES: DiagramNode[] = [
  {
    id: 'node-cameras',
    kind: 'camera',
    label: 'CÂMERAS DAS UNIDADES ESCOLARES',
    sublabel: 'Captação local (sujeita à confirmação por unidade)',
    x: 240,
    y: 30,
    width: 340,
    height: 68,
    fillColor: '#F8FAFC',
    borderColor: '#1D5FD6',
    textColor: '#0B1E36',
  },
  {
    id: 'node-infra',
    kind: 'network',
    label: 'INFRAESTRUTURA DE REDE',
    sublabel: 'Cabeamento estruturado, racks, switches e NVR',
    x: 240,
    y: 136,
    width: 340,
    height: 68,
    fillColor: '#F8FAFC',
    borderColor: '#334155',
    textColor: '#0B1E36',
  },
  {
    id: 'node-comm',
    kind: 'switch',
    label: 'CONECTIVIDADE E COMUNICAÇÃO',
    sublabel: 'Enlaces dedicados / rede institucional',
    x: 240,
    y: 242,
    width: 340,
    height: 68,
    fillColor: '#EFF6FF',
    borderColor: '#1D5FD6',
    textColor: '#0B1E36',
  },
  {
    id: 'node-integration',
    kind: 'server',
    label: 'SISTEMA DE INTEGRAÇÃO',
    sublabel: 'Plataforma DF360 · Roteamento e compatibilização',
    x: 240,
    y: 348,
    width: 340,
    height: 68,
    fillColor: '#EFF6FF',
    borderColor: '#1E40AF',
    textColor: '#0B1E36',
  },
  {
    id: 'node-ciade',
    kind: 'ciade',
    label: 'CIADE – POLÍCIA MILITAR DO DISTRITO FEDERAL',
    sublabel: 'Centro Integrado de Operações',
    x: 220,
    y: 454,
    width: 380,
    height: 74,
    fillColor: '#0B1E36',
    borderColor: '#0B1E36',
    textColor: '#FFFFFF',
  },
];

export const DEFAULT_CIADE_DIAGRAM_EDGES: DiagramEdge[] = [
  { id: 'e1', fromId: 'node-cameras', toId: 'node-infra', color: '#1D5FD6', style: 'solid', arrowEnd: true },
  { id: 'e2', fromId: 'node-infra', toId: 'node-comm', color: '#1D5FD6', style: 'solid', arrowEnd: true },
  { id: 'e3', fromId: 'node-comm', toId: 'node-integration', color: '#1D5FD6', style: 'solid', arrowEnd: true },
  { id: 'e4', fromId: 'node-integration', toId: 'node-ciade', color: '#0B1E36', style: 'solid', arrowEnd: true },
];
