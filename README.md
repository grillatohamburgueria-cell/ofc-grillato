# ofc-grillato

Repositório da Grillato Hamburgueria.

Os arquivos do projeto serão adicionados aqui. Cada alteração enviada para o GitHub pode disparar o deploy automático.

## Deploy automático

Cada envio para a branch `main` publica o site no GitHub Pages (`.github/workflows/deploy.yml`):

- **Site estático** (HTML, CSS, JS): publicado direto da raiz do repositório, que precisa ter um `index.html`.
- **Projeto com `package.json` e script `build`**: o workflow roda `npm run build` e publica a pasta `dist`, `build`, `out` ou `public`.

Endereço: https://grillatohamburgueria-cell.github.io/ofc-grillato/
