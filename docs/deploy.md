# 部署

在一台跟 GitLab 同一個內網的 Linux VM 上執行 picr-telemetry。下面的指令以 Ubuntu 為例。

## 1. 安裝 Node 24

```bash
node --version   # 需要 v24 或以上
```

`better-sqlite3` 在 Linux x64 有預先編譯好的檔案，一般不需要編譯工具。若安裝時要求編譯，請先安裝 `build-essential` 和 `python3`。

## 2. 建立帳號和資料夾

```bash
sudo useradd --system --home /opt/picr-telemetry --shell /usr/sbin/nologin picr
sudo mkdir -p /opt/picr-telemetry /var/lib/picr-telemetry
sudo chown picr:picr /var/lib/picr-telemetry
```

## 3. 安裝和建置

把這個 repository 放到 `/opt/picr-telemetry`，然後：

```bash
cd /opt/picr-telemetry
npm ci
npm run build          # 產生 dist/server 和 dist/web
npm prune --omit=dev   # 建置完成後移除開發用的套件
sudo chown -R picr:picr /opt/picr-telemetry
```

## 4. 設定

服務只讀環境變數，沒有設定檔：

| 變數 | 預設值 | 說明 |
| --- | --- | --- |
| `HOST` | `0.0.0.0` | 兩個 port 監聽的位址 |
| `INGEST_PORT` | `4318` | 接收 trace 的 port（`POST /v1/traces`） |
| `UI_PORT` | `8080` | Web UI、讀取 API 和 `/healthz` 的 port |
| `DATABASE_PATH` | `./data/picr-telemetry.sqlite` | SQLite 檔案的位置，資料夾不存在時會自動建立 |
| `RETENTION_DAYS` | `90` | 保留幾天；超過的 run 每天刪除一次 |

值不合法時（例如 `RETENTION_DAYS=abc`），服務會印出原因並停止。

## 5. 用 systemd 執行

```bash
sudo cp deploy/picr-telemetry.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now picr-telemetry
systemctl status picr-telemetry
curl http://127.0.0.1:8080/healthz   # {"status":"ok"}
```

要改設定時，編輯 unit 檔裡的 `Environment=` 行，再執行 `sudo systemctl restart picr-telemetry`。

## 6. 防火牆

trace 裡有被審查的程式碼和 prompt，而 UI 沒有登入、接收端也不驗證。請只開給需要的網段：

- `4318`：只開給 GitLab runner。
- `8080`：只開給團隊的網段。

```bash
sudo ufw allow from <GitLab runner 的網段> to any port 4318 proto tcp
sudo ufw allow from <團隊的網段> to any port 8080 proto tcp
```

## 7. 讓 pi-code-review 送資料過來

在 GitLab 的 **instance 或 group** 層級設定 CI/CD 變數（Settings → CI/CD → Variables）：

```text
OTEL_EXPORTER_OTLP_ENDPOINT=http://<這台 VM 的位址>:4318
```

所有專案的 pipeline 都會帶到這個變數，不用每個專案各自設定。不要把位址寫進專案的檔案。設定完成後，下一次 review 就會出現在 `http://<這台 VM 的位址>:8080/`。

## 8. 上線一週後

- 檢查資料庫大小，再決定保留天數：

  ```bash
  du -h /var/lib/picr-telemetry/
  ```

- 備份（建議每天一次）。服務執行中也可以安全備份：

  ```bash
  sqlite3 /var/lib/picr-telemetry/picr-telemetry.sqlite ".backup '/backup/picr-telemetry-$(date +%F).sqlite'"
  ```

## 更新版本

```bash
cd /opt/picr-telemetry
git pull
npm ci && npm run build && npm prune --omit=dev
sudo systemctl restart picr-telemetry
```

資料庫的 schema 會在服務啟動時自動升級。

## 用 Docker Compose 執行

這是 systemd 之外的另一種部署方式，兩種擇一，不要同時在同一台主機執行。主機只需要 Docker 和 Docker Compose，不需要安裝 Node。

### 啟動

```bash
cd /opt/picr-telemetry
docker compose up -d --build
docker compose ps                       # STATUS 應顯示 healthy
curl http://127.0.0.1:8080/healthz      # {"status":"ok"}
```

`compose.yaml` 把 `4318` 和 `8080` 發佈到主機，資料放在命名 volume `picr-data`（容器內的 `/data`）。重建或刪除容器不會刪掉資料。要改保留天數，在啟動前設定 `RETENTION_DAYS`，或寫進同資料夾的 `.env`：

```bash
RETENTION_DAYS=30 docker compose up -d
```

用 `docker compose logs -f` 看服務的輸出。

### 防火牆

> **注意：Docker 發佈的 port 不受 `ufw` 限制。** Docker 自己寫 `iptables` 規則，而且排在 `ufw` 之前。照上面的 `ufw allow` 設定後，`4318` 和 `8080` 仍然對整個網路開放。trace 裡有被審查的程式碼，請用下面其中一種方式限制來源。

方式一：只綁定在特定的主機位址。改 `compose.yaml` 的 `ports`，例如只綁在內網網卡：

```yaml
ports:
  - '10.0.0.5:4318:4318'
  - '10.0.0.5:8080:8080'
```

這只限制「哪張網卡可以連」，不能分來源網段。

方式二：在 `DOCKER-USER` chain 加規則，可以分來源網段。這個 chain 在 Docker 自己的規則之前執行。下面的 `-i eth0` 要換成對外的網卡；`--ctorigdstport` 是進入 NAT 之前的目的 port：

```bash
# 4318：只開給 GitLab runner
sudo iptables -I DOCKER-USER -i eth0 -p tcp -m conntrack --ctorigdstport 4318 ! -s <GitLab runner 的網段> -j DROP
# 8080：只開給團隊的網段
sudo iptables -I DOCKER-USER -i eth0 -p tcp -m conntrack --ctorigdstport 8080 ! -s <團隊的網段> -j DROP
```

`iptables` 規則重開機後會消失，請用 `iptables-persistent` 或等效工具保存。設定後，請從不在允許網段的機器用 `curl` 測試，確認連線被拒絕。

### 備份

映像裡沒有 `sqlite3`，所以改用 bind mount，在主機上備份。把 `compose.yaml` 的 volume 改成主機資料夾：

```yaml
volumes:
  - /var/lib/picr-telemetry:/data
```

並把資料夾交給容器內的 `node` 使用者（uid 1000），否則服務打不開資料庫：

```bash
sudo mkdir -p /var/lib/picr-telemetry
sudo chown 1000:1000 /var/lib/picr-telemetry
```

之後備份的指令跟 systemd 部署相同。服務執行中也可以安全備份：

```bash
sqlite3 /var/lib/picr-telemetry/picr-telemetry.sqlite ".backup '/backup/picr-telemetry-$(date +%F).sqlite'"
```

### 更新版本

```bash
cd /opt/picr-telemetry
git pull
docker compose up -d --build
```

資料庫的 schema 會在服務啟動時自動升級。要退回舊版時，用 `git checkout` 切到舊的 commit，再執行同一個指令。

### 從 systemd 換成 Docker Compose

1. 停掉舊的服務：`sudo systemctl disable --now picr-telemetry`。
2. 依上面的「備份」一節準備 bind mount 資料夾，把舊的 `/var/lib/picr-telemetry/picr-telemetry.sqlite` 複製進去，並 `chown 1000:1000`。複製前先停服務，並一起複製 `-wal` 和 `-shm` 檔（若有）。
3. 執行 `docker compose up -d --build`，用 `curl` 確認 `/healthz`。
4. 要退回時，執行 `docker compose down`，再 `sudo systemctl enable --now picr-telemetry`。
