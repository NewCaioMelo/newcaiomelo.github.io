# Music + Map (protótipo)

Página web que cria no Spotify uma playlist com a duração da viagem. Uso pessoal: o dono do app no Spotify, com Premium, e até 5 convidados.

- `motor.js`: escolhe as músicas e fecha o tempo (sem rede nem tela).
- `mapa.js`: lugares (Nominatim), rota (FOSSGIS/OSRM, sem trânsito) e links de navegação.
- `spotify.js`: login PKCE, busca e criação da playlist.
- `app.js`: telas.

## Configurar

1. Crie um app em <https://developer.spotify.com/dashboard> com Web API e o Redirect URI `https://newcaiomelo.github.io/music-map/`.
2. Inclua os convidados em User Management.
3. Cole o Client ID na tela Conexões ou em `config.js`. Nunca publique o Client Secret; o app não o usa.

## Rodar e testar

```
python3 -m http.server 8080 --bind 127.0.0.1   # na raiz do repositório
npm test                                        # dentro de music-map/
```

Localmente, cadastre também `http://127.0.0.1:8080/music-map/` como Redirect URI.
