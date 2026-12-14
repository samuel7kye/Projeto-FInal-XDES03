# Garagem Coletiva

Projeto final de Programação Web (XDES03). Membros cadastrados podem consultar a garagem, compartilhar seus carros, retirar carros de outros membros e registrar devoluções.

## Como executar

Use Node.js 22.12 ou superior na linha 22, ou Node.js 24. No PowerShell, a partir da raiz do projeto:

```powershell
npm install
Copy-Item api/.env.example api/.env
npm run db:setup
npm run dev
```

A FleetByte é pública e dispensa chave. O Express usa a URL padrão do catálogo ou o valor de `FLEET_CATALOG_URL` em `api/.env`. [Documentação da FleetByte](https://disturbingbyte.pt/en/garagem)

Abra [Garagem Coletiva](http://localhost:3000). O Express roda na porta 4000 e o navegador o acessa por meio das rotas `/api` do Next.js. O comando `db:setup` prepara o arquivo `api/prisma/garage.db`, aplica as migrações pendentes e gera o Prisma Client. Para visualizar os dados no Prisma Studio, rode `npm run db:studio` em outro terminal.

## Regras implementadas

- O cadastro de um veículo disponibiliza esse veículo aos outros membros elegíveis.
- Para retirar o carro de outro membro, é preciso ter ao menos um carro cadastrado. SUV, Sedan e Hatch compartilham o mesmo grupo de acesso.
- Para retirar um esportivo, é preciso ter um esportivo cadastrado. A classificação é declarada pelo proprietário no cadastro.
- A retirada ocupa o carro imediatamente. Só o membro que o retirou pode devolvê-lo. O banco mantém o registro de cada retirada e devolução.
- A FleetByte sugere marcas durante a digitação. A busca de modelos filtra localmente os resultados da marca. O seletor de ano usa os intervalos de produção das versões cadastradas no catálogo.
- O proprietário pode editar cor e ano ou excluir o carro. A exclusão libera a placa e preserva o histórico. Um carro em uso precisa ser devolvido antes da exclusão.
- A ficha técnica é consultada sob demanda. Resultados do catálogo ficam em cache na memória por até 15 minutos. Carros já cadastrados continuam acessíveis durante falhas da API externa.

## Como reconstruir para estudar

### 1. Banco de dados

Comece pelo [schema do Prisma](api/prisma/schema.prisma). O SQLite guarda os dados em um arquivo local. O Prisma é o ORM que gera o cliente TypeScript para consultar esse banco. O Express fornece as rotas HTTP. A migração SQL cria as tabelas e os índices a partir do modelo. Em um exercício novo, depois de modificar o schema, execute `npm exec -w api -- prisma migrate dev --name minha_alteracao`. Para aplicar as migrações já versionadas deste projeto, use `npm run db:setup`. [Documentação do Prisma com SQLite](https://www.prisma.io/docs/orm/v6/overview/databases/sqlite).

As relações principais são `Member 1:N Car`, `Car 1:N Loan` e `Member 1:N Loan`. Cada empréstimo aberto tem `activeCarId` igual ao ID do carro. O índice único bloqueia uma segunda retirada simultânea. Ao devolver, o serviço grava a data e limpa `activeCarId`, liberando o carro e preservando o histórico.

### 2. Cadastro, login e sessão

Monte as rotas em [server.ts](api/src/server.ts). O [controller de autenticação](api/src/controllers/auth.ts) valida os dados, chama o [service de autenticação](api/src/services/auth.ts) e escreve o cookie. No cadastro, o service usa scrypt com um salt aleatório para derivar o hash da senha. No login, deriva um hash com o salt armazenado e compara os valores. Se a senha estiver correta, a API cria um token aleatório, guarda seu hash com validade de sete dias e envia o token em um cookie HttpOnly. O middleware `requireMember` busca a sessão e disponibiliza o membro para as rotas protegidas. O logout revoga a sessão e remove o cookie.

### 3. Consulta externa e cadastro de carros

Recrie primeiro a busca de marcas e depois a busca de modelos da marca selecionada. O [service de catálogo](api/src/services/catalog.ts) valida as respostas da FleetByte e reutiliza chamadas recentes. Ao salvar um veículo ou trocar seu ano, a API valida a combinação de marca, modelo e ano usando as versões de produção. O [controller de garagem](api/src/controllers/garage.ts) valida placa, cor, ano e classe antes de chamar o service. [Documentação da FleetByte](https://disturbingbyte.pt/en/garagem).

### 4. Regras de empréstimo e interface

Implemente `accessReason` no [service de garagem](api/src/services/garage.ts). Ela explica o bloqueio na listagem e também valida a retirada no servidor. Em seguida, monte o formulário de veículo e a consulta por classe no Next.js. Siga uma ação completa no código: a página chama `POST /api/cars/:id/loans`, o Next.js encaminha ao Express, o middleware autentica, o controller pega o ID do carro e o service aplica a regra e grava a retirada com Prisma. A interface atualiza a lista com a resposta da próxima consulta.


| Método e rota no navegador | Ação |
| --- | --- |
| `POST /api/auth/register` | Criar conta |
| `POST /api/auth/login` | Entrar |
| `GET /api/auth/me` | Consultar sessão |
| `POST /api/auth/logout` | Encerrar sessão |
| `GET /api/catalog?search=Toyo` | Consultar marcas |
| `GET /api/catalog/models?makeId=...` | Consultar modelos da marca |
| `GET /api/catalog/years?modelId=...` | Consultar anos disponíveis para o modelo |
| `GET /api/catalog/specs?make=Toyota&model=Corolla&year=2025` | Consultar ficha técnica |
| `GET /api/cars` | Consultar a garagem |
| `POST /api/cars` | Cadastrar e compartilhar veículo |
| `PATCH /api/cars/:id` | Editar cor e ano |
| `DELETE /api/cars/:id` | Excluir veículo próprio |
| `POST /api/cars/:id/loans` | Retirar veículo |
| `PATCH /api/loans/:id/return` | Devolver veículo |
