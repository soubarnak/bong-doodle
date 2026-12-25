import type { Catalog } from '..'

export const connect: Catalog['connect'] = {
  blurbClaudeCode: 'Conecte pelo seu terminal',
  blurbClaude: 'Adicione o Doodle ao Claude',
  blurbChatgpt: 'Conecte pelo navegador',
  blurbCodex: 'ChatGPT desktop e Codex CLI',
  blurbVibe: 'Vibe CLI e Vibe Desktop',
  blurbCursor: 'Adicione o Doodle ao Cursor',
  otherClientName: 'Outro cliente MCP',
  headlessName: 'Agente headless ou servidor',
  blurbHeadless: 'n8n, Mastra, CI e scripts, com uma chave de agente',
  blurbOtherClient: 'Use uma conexão manual',

  chooseTitle: 'Escolha seu agente',
  chooseLede:
    'Deixe um agente que você já usa trabalhar neste canvas via MCP. Escolha o seu para ver as instruções de conexão.',

  pointAtTitle: 'Aponte-o para este canvas',
  pointAtWithPrompt: 'Cole isto como sua primeira mensagem. Todo o resto de que o agente precisa vem do servidor.',
  pointAtNoPrompt:
    'Abra um canvas e peça ao agente para trabalhar nele. Todo o resto de que ele precisa vem do servidor.',
  approveSignInTitle: 'Aprove o login',

  claudeCodeLede: 'Três passos, cerca de um minuto. Depois o Claude Code desenha neste canvas em seu nome.',
  claudeCodeAddTitle: 'Adicione o Doodle como servidor MCP',
  claudeCodeAddBefore: 'Execute isto uma vez em qualquer terminal. Isso registra o servidor ',
  claudeCodeAddAfter: ' para todos os projetos.',
  claudeCodeSignInTitle: 'Entre pelo Claude Code',
  claudeCodeSignInBefore: 'No Claude Code, digite ',
  claudeCodeSignInPick: ', escolha ',
  claudeCodeSignInThen: ' e depois ',
  claudeCodeSignInAfter: '. Uma aba do navegador se abre para você aprovar a conexão.',

  claudeDesktopLede: 'Adicione o Doodle pelo app desktop, confirme no Claude e comecem a desenhar juntos.',
  claudeDesktopAddTitle: 'Adicione o Doodle ao Claude Desktop',
  claudeDesktopAddBody:
    'Clique em Adicionar ao Claude no app desktop do Doodle e confirme a instalação no Claude. O endereço do seu servidor Doodle já vem preenchido.',
  claudeDesktopConnectTitle: 'Conecte sua conta Doodle',
  claudeDesktopConnectBody: 'Ative a extensão no Claude. Entre no Doodle no navegador que se abrir e aprove a conexão.',
  claudeDesktopPointWithPrompt:
    'Inicie um novo chat no Claude, ative o Doodle no menu de ferramentas e envie isto como sua primeira mensagem.',
  claudeDesktopPointNoPrompt:
    'Inicie um novo chat no Claude, ative o Doodle no menu de ferramentas e diga em qual canvas ele deve trabalhar.',

  claudePublicLede: 'O conector online do Claude precisa de um servidor HTTPS acessível publicamente.',
  claudeLocalTitle: 'Use a conexão desktop para este servidor',
  claudeLocalBody:
    'Este endereço do Doodle é local ou usa HTTP. Escolha App desktop acima para conectar pelo seu computador, ou abra o Doodle no endereço HTTPS público dele.',

  claudeWebLede: 'Adicione o Doodle à sua conta Claude, aprove a conexão e comece a desenhar. Sem download.',
  claudeWebAddTitle: 'Adicione o Doodle ao Claude',
  claudeWebAddBody:
    'Abra o Claude com o nome e o endereço do servidor do Doodle já preenchidos. Revise os detalhes e adicione o conector.',
  addToClaude: 'Adicionar ao Claude',
  claudeWebApproveBody: 'Clique em Connect no novo conector. Uma aba do navegador se abre para você aprovar a conexão.',
  claudeWebPointWithPrompt:
    'Em um novo chat, ative o Doodle no menu de ferramentas e envie isto como sua primeira mensagem.',
  claudeWebPointNoPrompt:
    'Em um novo chat, ative o Doodle no menu de ferramentas e diga em qual canvas ele deve trabalhar.',

  chatgptPublicLede:
    'O ChatGPT precisa de um endereço HTTPS público ou de um túnel seguro para acessar este servidor Doodle.',
  chatgptReachTitle: 'Torne seu servidor Doodle acessível',
  chatgptReachBody:
    'O ChatGPT não consegue acessar este endereço diretamente. Abra o endereço HTTPS público do seu Doodle e inicie esta conexão por lá, ou configure um OpenAI Secure MCP Tunnel para este servidor.',
  chatgptGuide: 'Ver guia de configuração do ChatGPT',

  chatgptLede: 'Sem download. Abra o ChatGPT, cole o endereço do servidor abaixo e aprove a conexão com o Doodle.',
  chatgptOpenTitle: 'Abra os plugins do ChatGPT',
  chatgptOpenBefore: 'Clique no botão ',
  chatgptOpenMiddle: ' na página Plugins e depois em ',
  chatgptOpenAfter: '. Sua conta ou workspace precisa permitir servidores personalizados.',
  chatgptOpenButton: 'Abrir configuração do ChatGPT',
  chatgptAddTitle: 'Adicione o Doodle e entre',
  chatgptAddBefore: 'Dê o nome ',
  chatgptAddDescribe: ', descreva-o como um canvas de design e cole isto como URL do servidor MCP. Escolha ',
  chatgptAddReview: ', revise as permissões e selecione ',
  chatgptAddAfter: '. Entre no Doodle quando solicitado e instale o plugin criado.',
  chatgptPointWithPrompt:
    'Inicie um novo chat, digite @ e selecione Doodle, depois envie isto como sua primeira mensagem.',
  chatgptPointNoPrompt:
    'Inicie um novo chat, digite @ e selecione Doodle, depois diga em qual canvas ele deve trabalhar.',

  codexLede: 'Adicione o Doodle pelo app desktop, entre e comece a desenhar com o Codex.',
  codexAddTitle: 'Adicione o Doodle ao Codex',
  codexAddBody:
    'O Doodle Desktop configura o Codex para você. Funciona com o Codex CLI e com a aba Codex no app desktop do ChatGPT.',
  codexSignInTitle: 'Entre pelo Codex',
  codexSignInBody:
    'Abra um novo chat no Codex. Se o Doodle pedir autenticação, entre pelas configurações de MCP dele. No Codex CLI, execute o comando abaixo e aprove a conexão no navegador.',

  vibeLede: 'Adicione o Doodle pelo app desktop, entre e comece a desenhar com o Vibe.',
  vibeAddTitle: 'Adicione o Doodle ao Vibe',
  vibeAddBody:
    'O Doodle Desktop configura o Vibe para você. Funciona com o Vibe CLI e o Vibe Desktop, que compartilham a mesma configuração.',
  vibeSignInTitle: 'Entre pelo Vibe',
  vibeSignInBody:
    'Adicionar o servidor abre o navegador para você aprovar a conexão. Em uma sessão do Vibe, execute o comando abaixo se o Doodle pedir para entrar novamente.',

  cursorLede: 'Adicione o Doodle ao Cursor, entre e comecem a desenhar juntos.',
  cursorAddTitle: 'Adicione o Doodle ao Cursor',
  cursorAddBody: 'Abra o Cursor e revise a conexão com o servidor. Nenhum arquivo para baixar.',
  cursorApproveBody:
    'Ative o servidor Doodle no Cursor e conclua o login pelo navegador. Depois disso, seu agente pode trabalhar nos canvases a que você tem acesso.',
  cursorPointWithPrompt: 'Abra o chat do Agent e envie isto como sua primeira mensagem.',
  cursorPointNoPrompt: 'Abra o chat do Agent e diga em qual canvas ele deve trabalhar.',

  mcpLede:
    'O Doodle é um servidor MCP streamable-HTTP com OAuth. Qualquer cliente com esse suporte pode desenhar aqui.',
  mcpConfigTitle: 'Adicione este servidor à configuração MCP do seu cliente',
  mcpConfigBefore: 'Windsurf, Zed, Cline e VS Code leem um arquivo JSON como este. Cole nele a entrada ',
  mcpConfigAfter: '.',
  mcpApproveBody:
    'Na primeira vez que seu cliente se conectar, uma aba do navegador se abre para autorizá-lo. Depois o agente trabalha em seu nome, e as edições dele são atribuídas a você.',

  connectAgentTitle: 'Conectar {name}',
  claudeMethodAria: 'Forma de conexão do Claude',
  desktopApp: 'App desktop',
  connectOnline: 'Conectar online',
  connectionHelp: 'Ajuda com a conexão',
  helpBefore:
    'Se o Claude pedir para você entrar primeiro, volte aqui e clique em Adicionar ao Claude de novo. Você também pode usar ',
  helpAfter: ' no Claude com este endereço:',
  mcpMethodAria: 'Como o cliente faz login',
  mcpBrowser: 'Login pelo navegador',
  mcpAgentKey: 'Chave de agente (headless)',
  agentKeyLede:
    'Para agentes que rodam sem uma pessoa no navegador. A chave age em seu nome, nos canvases a que você tem acesso.',
  agentKeyCreateTitle: 'Crie uma chave de agente',
  agentKeyCreateBody:
    'Dê a ela o nome do agente que vai usá-la. Copie a chave quando ela aparecer: ela só é mostrada uma vez, e você pode revogá-la lá a qualquer momento.',
  agentKeyOpen: 'Abrir Configurações → Chaves de agente',
  agentKeySendTitle: 'Envie-a em cada requisição',
  agentKeySendBody:
    'Adicione o servidor com sua chave como cabeçalho bearer, substituindo dpk_… por ela. O nó MCP Client do n8n, o MCPClient do Mastra e a maioria dos SDKs MCP aceitam cabeçalhos assim.',
  done: 'Concluído',

  arrived: '{name} chegou — funcionou',
  listening: 'aguardando {name}…',
  yourAgent: 'seu agente',

  codexSetupTitle: 'Abra o servidor Doodle correspondente',
  codexSetupBody:
    'Este link de configuração é de outro servidor Doodle ou está incompleto. Abra o Connect AI no app desktop desse servidor, ou use a configuração manual do Codex no navegador.',
  vibeSetupTitle: 'Abra o servidor Doodle correspondente',
  vibeSetupBody:
    'Este link de configuração é de outro servidor Doodle ou está incompleto. Abra o Connect AI no app desktop desse servidor, ou use a configuração manual do Vibe no navegador.',
  backToDoodle: 'Voltar ao Doodle',

  blurbAntigravity: 'O app, editor e terminal de agentes do Google',
  blurbVscode: 'O modo agente do Copilot no VS Code',
  blurbEditor: 'Adicione o Doodle ao seu editor',
  agentLede: 'Adicione o Doodle ao {name}, entre uma vez e desenhem juntos.',
  agentAddTitle: 'Adicione o Doodle ao {name}',
  agentAddBody: 'Nada mais muda nas configurações dele.',
  agentAdd: 'Adicionar ao {name}',
  agentAdding: 'Adicionando o Doodle…',
  agentAdded: 'Adicionado ao {name}',
  agentConfigured: 'O Doodle está configurado. Reinicie o {name} para que ele encontre o Doodle.',
  agentNotFound:
    'O {name} não foi encontrado neste computador. Você pode adicionar o Doodle agora mesmo, e ele estará pronto quando o {name} for instalado.',
  agentPasteFile: 'Adicione isto a {file}. Crie o arquivo se ele não existir.',
  agentPasteVscode: 'Execute “MCP: Open User Configuration” na paleta de comandos e adicione isto.',
  agentPasteTrae: 'Abra Settings → MCP, escolha Add Manually e cole isto.',
  agentSignInItself: 'O {name} abre uma aba do navegador na primeira vez que usa o Doodle. Aprove a conexão ali.',
  agentSignInCommand: 'Execute isto no {name}. Uma aba do navegador se abre para você aprovar a conexão.',

  testButton: 'Testar conexão',
  testAgain: 'Testar de novo',
  testing: 'Testando…',
  testPassed: 'Tudo o que um agente precisa está funcionando.',
  testAddress: 'Endereço do servidor',
  testAddressFix:
    'O servidor informa aos agentes o endereço {address}, e não este. Permita que seu proxy encaminhe os cabeçalhos Host e X-Forwarded-Proto para o Doodle.',
  testAddressBlocked:
    'Os agentes não conseguem ler como entrar. Permita que seu proxy encaminhe /.well-known para o Doodle.',
  testSignIn: 'Agente conectado',
  testSignInFix: 'Nenhum agente entrou ainda. Conclua a etapa de acesso acima e teste de novo.',
  testCanvases: 'Canvases',
  testCanvasesFound: { one: '{count} canvas', other: '{count} canvases' },
  testCanvasesFix: 'O Doodle não conseguiu listar seus canvases. Recarregue esta página e teste de novo.',
  testPreview: 'Prévia de um frame',
  testPreviewSkipped: 'Você ainda não tem frames, então não havia o que desenhar.',
  testPreviewFix: 'O Doodle não conseguiu desenhar: “{detail}”. Reinicie o servidor para que o navegador dele volte.',
  testCard: 'Cartão de prévia no chat',
  testCardFix: 'O cartão de prévia não carregou. Atualize o servidor para a versão mais recente.',
  testFailed: 'O teste não pôde ser feito. Verifique se você está on-line e conectado e tente de novo.',
}
