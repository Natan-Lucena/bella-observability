# Changesets

Cada mudança que deve gerar uma nova versão de um pacote publicado precisa de um changeset:

```bash
pnpm changeset
```

Escolha os pacotes afetados, o tipo de versão (patch, minor, major) e escreva um resumo em PT-BR.
O workflow de release abre um PR de versão e, quando ele é mergeado, publica no npm.
