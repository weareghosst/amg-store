# Avisos de novos produtos da AMG

No Android, o convite para ativar as notificações aparece abaixo da busca. Quem escolher **Agora não** pode ativar os avisos depois em **Novidades**.

Na página inicial do site ou do app Android, entre em **Novidades** e escolha **Ativar avisos**. Confirme a permissão no dispositivo. Para cancelar, use **Desativar avisos** no mesmo lugar. Cada navegador e cada instalação do app têm sua própria inscrição. Não é preciso criar conta.

Quando o produto estiver ativo e com estoque acima de zero pela primeira vez, o servidor enviará um aviso com o nome do produto. O toque abre a página dele. Cada item de uma importação gera um aviso individual. Um lote de 30 novos produtos pode gerar 30 avisos por dispositivo. Revisões de preço ou imagem, reativação e reposição de um item já anunciado não geram outro aviso. Excluir e recriar gera um novo ID.

## 1. Preparar a publicação

Use o projeto existente com Node.js 22 e o banco Postgres da loja. Faça o primeiro teste em homologação com um banco e um projeto Firebase separados. O tópico é compartilhado por todos os usuários do mesmo projeto Firebase. Não use as credenciais de produção em previews.

1. Antes da instalação, abra **Admin → Produtos** no sistema atual. Confira que a sincronização do catálogo anterior já terminou, inclusive a última importação. Isso evita que itens antigos ainda ausentes do banco entrem como novos.
2. No banco correto, aplique **sql/notificacoes.sql** pelo editor SQL do Supabase ou pelo psql com o proprietário das tabelas. O arquivo instala a fila e o gatilho e marca os itens já disponíveis para que não sejam enviados. O comando db:push sozinho não cria o gatilho. A conexão do servidor precisa ter acesso à tabela com RLS, por exemplo como seu proprietário.
3. Confira os registros iniciais com a consulta abaixo. Imediatamente após a instalação, sem novos produtos, o total pendente deve ser zero.

```sql
SELECT count(*) AS pendentes FROM public.product_notifications
WHERE next_attempt_at IS NOT NULL AND sent_at IS NULL;
```

## 2. Configurar o Firebase e o site

No [Firebase Console](https://console.firebase.google.com/), crie ou selecione um projeto da AMG. Registre um aplicativo **Web** e um **Android** no mesmo projeto. Use o pacote Android **br.com.amgdistribuicao.app**.

Ative a API Firebase Cloud Messaging v1 e a API FCM Registration. Na configuração do projeto, abra Cloud Messaging e gere um par de chaves Web Push. Guarde a chave **pública** VAPID para o site. Para o servidor, use uma conta de serviço exclusiva com a função Firebase Cloud Messaging API Admin no projeto. Não publique a chave privada no Git, em variáveis públicas, no APK ou no chat.

Cadastre as variáveis abaixo no projeto da loja na Vercel, no ambiente correspondente, antes do build. Mantenha as variáveis já usadas pela loja, inclusive DATABASE_URL.

| Variável | Valor |
| --- | --- |
| FIREBASE_SERVICE_ACCOUNT_JSON | Segredo do servidor. JSON completo da conta de serviço em uma única linha, preservando as quebras escapadas da chave privada |
| NEXT_PUBLIC_FIREBASE_API_KEY | apiKey do app Web |
| NEXT_PUBLIC_FIREBASE_PROJECT_ID | projectId do app Web |
| NEXT_PUBLIC_FIREBASE_APP_ID | appId do app Web |
| NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID | messagingSenderId do app Web |
| NEXT_PUBLIC_FIREBASE_VAPID_KEY | Chave pública Web Push |
| CRON_SECRET | Segredo forte compartilhado apenas com o agendador. Preserve o existente se já estiver em uso |

O servidor usa o tópico fixo **amg-novos-produtos**. Ele não armazena uma lista de tokens de clientes no banco. O navegador ou app guarda o identificador local para cancelar a inscrição. O serviço de push gerencia as inscrições. As permissões e as políticas do dispositivo podem afetar a entrega.

Publique o site incluindo as rotas da API e o arquivo público amg-push.js. Confira a página inicial em HTTPS em um navegador com suporte a Web Push. O botão fica oculto sem as variáveis necessárias. Se a permissão foi bloqueada, libere-a nas configurações do navegador.

## 3. Distribuir o Android

Baixe **google-services.json** do app Android no Firebase. Esse arquivo é diferente do JSON privado da conta de serviço.

- Para compilar localmente, salve o arquivo em **mobile/android/app/google-services.json** antes de rodar os comandos abaixo. Confira VITE_API_URL. O padrão é https://www.amgcentrodedistribuicao.com.br.
- No GitHub Actions, configure o segredo do repositório **GOOGLE_SERVICES_JSON** com o conteúdo integral do arquivo Android. Em Actions, execute **Gerar APK Android** na branch de publicação. Sem o segredo ou em um pull request, o APK de teste é gerado sem o botão de avisos.

```sh
npm --prefix mobile ci
npm --prefix mobile run sync
npm --prefix mobile run android
```

No Android Studio, use JDK 21 e SDK 36. Gere uma versão de distribuição assinada com a mesma chave usada na versão publicada. Confira se o versionCode do APK é maior que o último número distribuído e ajuste se necessário. O APK de debug do fluxo atual é apenas para teste. Os clientes precisam atualizar o aplicativo para receber este recurso.

## 4. Novas tentativas e operação

O envio normal começa depois da resposta do painel ou da sincronização. Se houver interrupção, o pedido fica na fila. Para repetir envios pendentes e cobrir alterações feitas diretamente no banco, configure uma das opções abaixo.

- O fluxo na branch main apresenta uma identidade temporária do GitHub Actions. O servidor confere emissor, destinatário, repositório, arquivo, evento e branch antes de processar a fila. A agenda pede execução a cada 15 minutos, sujeita a atrasos do GitHub. Configure AMG_PUSH_CRON como false para pausar.
- Aplique sql/loja.sql no banco uma única vez antes de publicar esta versão. Em Administração → Central da loja, confira os avisos aceitos pelo Firebase e as pendências. Use o teste individual após habilitar avisos no próprio navegador. Campanhas coletivas exigem confirmação.
- Ou use seu agendador para fazer GET em **/api/cron/notifications** com o cabeçalho Authorization no formato Bearer seguido de um espaço e do valor de CRON_SECRET.

Cada evento tem até seis tentativas em 24 horas. Antes do envio, o servidor confere se o item continua ativo e com estoque. Um envio aceito pelo Firebase não garante que todos os aparelhos o exibam. Em caso de interrupção após o aceite e antes da gravação no banco, o envio pode se repetir. O identificador do produto agrupa o aviso na bandeja. Acompanhe os registros com a consulta abaixo.

```sql
SELECT p.name, n.attempts, n.next_attempt_at, n.sent_at
FROM public.product_notifications n JOIN public.products p ON p.id = n.product_id
WHERE n.next_attempt_at IS NOT NULL
ORDER BY n.created_at DESC LIMIT 30;
```

Para interromper os envios, desative o agendador, remova a variável privada de serviço do servidor e faça um novo deploy. Revise os registros pendentes antes de reativar. Mantenha a tabela para preservar o histórico.

## 5. Verificar antes de divulgar

```sh
npm ci
npm run test:push
npm run lint
npm run build
```

Os testes usam Postgres local em memória, mensagens simuladas e um navegador simulado. Não requerem chaves. Em homologação, use dispositivos de teste e uma conta de administrador.

1. Ative os avisos no navegador e no Android atualizado. Feche o site e deixe o app em segundo plano.
2. Cadastre um produto inativo com estoque e um ativo sem estoque. Nenhum deve gerar aviso ainda.
3. Ative o primeiro e adicione estoque ao segundo. Verifique o aviso individual em cada dispositivo e abra o produto pelo toque.
4. Edite o preço, depois zere e reponha o estoque. Confira que nenhum aviso novo chegou.
5. Desative os avisos em um dispositivo e crie outro produto disponível. Apenas o dispositivo ainda inscrito deve receber o aviso.
6. Confira o recebimento com o app aberto e fechado e repita com uma pequena importação de produtos novos.

Referências oficiais: [registro Web](https://firebase.google.com/docs/cloud-messaging/web/get-started), [inscrições em tópicos](https://firebase.google.com/docs/cloud-messaging/manage-topic-subscriptions), [envio para tópicos](https://firebase.google.com/docs/cloud-messaging/send-topic-messages) e [Capacitor para Android](https://capacitorjs.com/docs/v8/apis/push-notifications).
