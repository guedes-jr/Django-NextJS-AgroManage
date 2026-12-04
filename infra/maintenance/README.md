# Manutenção do servidor

Instalação (uma vez, como root, a partir da raiz do projeto):

```bash
install -m 755 infra/maintenance/server_cleanup.sh /usr/local/sbin/agromanage-server-cleanup
install -D -m 644 infra/maintenance/journald-agromanage.conf /etc/systemd/journald.conf.d/agromanage.conf
install -m 644 infra/systemd/agromanage-cleanup.service infra/systemd/agromanage-cleanup.timer /etc/systemd/system/
systemctl restart systemd-journald
systemctl daemon-reload && systemctl enable --now agromanage-cleanup.timer
```

- `agromanage-cleanup.timer`: faxina todo domingo às 04:15 (`journalctl -u agromanage-cleanup` mostra o que foi liberado).
- Logs do sistema: no máximo 300 MB e 1 mês.
- O deploy (`scripts/update_project.sh`) limpa o cache do npm após o build.
- Ao alterar `server_cleanup.sh`, reinstale a cópia em `/usr/local/sbin`.
