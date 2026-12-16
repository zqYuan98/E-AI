# 部署

## 用 Docker（推荐）

需要一台装了 Docker（带 Compose）的机器。云服务器建议至少 2 核、4 GB 内存，构建镜像时要用到。

```bash
git clone https://github.com/KKKKhazix/AIHOT.git myhot
cd myhot
node scripts/init-env.ts --llm-key <你的模型 API Key>
```

`init-env.ts` 会生成 `.env`，填好随机密钥。机器上没有 Node 的话，把 `.env.example` 复制成 `.env`，自己填 `SESSION_SECRET`、`IMG_PROXY_SIGN_SECRET`、`POSTGRES_PASSWORD`（各用 `openssl rand -hex 32` 生成）和 `LLM_API_KEY`。

启动前检查 `.env` 的 `SITE_URL`：本机试用保留 `http://localhost:3000`；部署到服务器时改成读者实际访问的地址。例如通过服务器 IP 访问时（把示例 IP 换成自己的）：

```dotenv
SITE_URL=http://192.0.2.10:3000
```

RSS、分享链接、站点地图和 Agent Markdown 中的绝对链接都使用这个值，不会随浏览器访问的地址自动改变。使用域名和 HTTPS 时按下方「配域名和 HTTPS」设置。

配置完成后启动：

```bash
docker compose up -d --build
```

启动后打开 `http://服务器地址:3000`。第一次启动会导入示范信源，一两分钟后开始出现内容；第一次导入的一百多条资料大约半小时处理完（每条都要预筛、评分、结构化、写标题摘要，再归组）。

`docker compose` 启动五个容器。`db` 运行 PostgreSQL 17，`setup` 执行迁移和种子数据后退出，`api` 在内网 3001 端口提供接口，`web` 在 3000 端口渲染网页并代理接口，`worker` 处理采集、模型和定时任务。反向代理指向 `web:3000`。

### 在中国大陆的服务器上

- 构建时 npm 走国内镜像：`docker compose build --build-arg NPM_REGISTRY=https://registry.npmmirror.com`，然后 `docker compose up -d`。
- 拉取 Docker 镜像慢，先给 Docker 配置镜像加速。
- 海外信源抓不到时，在 `.env` 里设置 `EGRESS_PROXY_URL`：抓信源和图片时走这个代理，调用模型接口不走。
- 对外提供网站服务需要先完成 ICP 备案，备案号填在 `site/site.ts` 的 `icp`。

### 配域名和 HTTPS

先把域名解析到服务器，然后在 `.env` 里设置：

```bash
SITE_URL=https://example.com
SITE_DOMAIN=example.com
PORT=127.0.0.1:3000        # 3000 端口只给本机的 Caddy 用，不直接对外
```

再用带 HTTPS 的方式启动，Caddy 会自动申请和续期证书：

```bash
docker compose --profile https up -d --build
```

已经有 Nginx 的话，不用 Caddy，把站点反向代理到 `http://127.0.0.1:3000`，带上 `proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;`、`proxy_set_header X-Forwarded-Proto $scheme;` 和 `proxy_set_header X-Real-IP $remote_addr;`。`SITE_URL` 一定要写成读者实际访问的地址：生成的链接、RSS、分享图和 MCP 都用它。

MCP 默认接受 `SITE_URL` 的主机以及 `localhost`、`127.0.0.1`、`[::1]`。额外主机用 `MCP_ALLOWED_HOSTS` 配置，以逗号分隔，例如 `extra.example:8443,[2001:db8::1]`。主机名不区分大小写，IPv6 必须加方括号；可带 0–65535 的十进制端口，匹配时忽略端口。包含路径、用户信息或非法端口的配置不会生效。`127.1` 等别名需要明确列入；此配置只影响 Host 校验，不扩大浏览器 Origin 许可。

前面有 Nginx、CDN 这类缓存时，要遵循应用返回的缓存期限（`Cache-Control`）：公开网页、导航数据、API、RSS、条目 Markdown、报告分享图、站点地图，以及接入说明 `/api/v1/agent` 和 `/openapi-v1.json`（五分钟到期后也要重新验证），都不要另加更长的缓存期，不要在到期后离线返回旧内容，也不要在转发旧响应时重新起算它的寿命；不要让代理和 CDN 叠加缓存动态内容。框架不代管自建站的 CDN，也不替它清缓存。

### 内网部署（装了 access 模块、和别的业务共用服务器）

站点装了 `modules/access` 时，所有页面和接口都要登录。和别的业务共用一台服务器时，用独立的项目名，并叠上 `deploy/internal.compose.yml`：镜像名不和别的项目重名，数据库、文件和证书放在数据盘的目录里，数据库密码必须填，容器日志有上限，web 带健康检查。

对外只开一个 HTTPS 端口，不占 80/443：Caddy 在容器里终结 TLS，用自己的证书颁发机构签发证书（非标准端口没法用 Let’s Encrypt 验证）。下面以子域名 `power.notvitamin.com`（解析到这台服务器）和端口 18460 为例；换子域名只改 `SITE_URL` 和 `SITE_DOMAIN`。

1. `.env` 里除了必填项，再写：

   ```bash
   SITE_URL=https://power.notvitamin.com:18460   # 必须和同事浏览器里输入的地址一字不差（含端口），否则登录被拒（403）
   SITE_DOMAIN=power.notvitamin.com
   CADDYFILE=./deploy/Caddyfile.internal
   CADDY_HTTPS=192.168.0.37:18460                # 对外的唯一端口，绑内网网卡；先确认空闲
   CADDY_HTTP=127.0.0.1:18461                    # 用不到，只是不占 80
   SITE_TLS=internal                             # Caddy 自带证书；有公司证书时写 "/certs/fullchain.pem /certs/key.pem" 并设 CERT_DIR
   PORT=127.0.0.1:18110                          # web 只给本机的 Caddy 和检查用，不能对外（见下）
   TRUST_PROXY=true                              # 访客地址从 Caddy 的 X-Forwarded-For 读，登录限流按它计数
   POWERAI_DATA_ROOT=/rdata/powerai-ai-internal
   APP_UID=1001                                  # 部署用户的 `id -u` 和 `id -g`：容器以这个身份运行，数据目录归部署用户所有，不需要 root
   APP_GID=1001
   APP_SUBNET=10.213.77.0/24                     # 项目网络的网段；Docker 报 “all predefined address pools have been fully subnetted” 时必须指定，选主机上没人用的（docker network ls、ip route 看）
   COLLECT_ENABLED=false                         # 首次启动先关着，确认登录、成员和页面正常，再打开
   MODEL_CALLS_ENABLED=false
   ```

   `TRUST_PROXY=true` 时 web 采信转发头，所以 `PORT` 只能绑 `127.0.0.1`：直接对外的话，访客可以自报地址绕过登录限流。

2. 启动（`POWERAI_DATA_ROOT` 要在部署用户可写的磁盘上；`/rdata` 这类 root 属主的目录，先请管理员建好 `powerai-ai-internal` 并把属主改成部署用户）：

   ```bash
   mkdir -p /rdata/powerai-ai-internal/{db,data,caddy}
   C="docker compose -p powerai-ai-internal -f docker-compose.yml -f deploy/internal.compose.yml --profile https"
   $C build && $C run --rm setup && $C up -d
   $C ps                                                          # web 显示 healthy
   $C exec -T web node scripts/smoke.ts --base http://127.0.0.1:3000   # 匿名边界：页面跳登录页、接口 401
   ```

3. 证书：导出 Caddy 的根证书，发给同事装到“受信任的根证书颁发机构”（Windows 双击 `.crt` 安装；macOS 用钥匙串设为始终信任；手机在设置里安装并信任）。根证书存在数据盘的 `caddy/` 下，重建容器不会变；丢了它就要重新分发。

   ```bash
   $C exec -T caddy cat /data/caddy/pki/authorities/local/root.crt > powerai-root.crt
   ```

4. 首个管理员用 `.env` 里的 `ADMIN_PASSWORD` 从 `https://power.notvitamin.com:18460/admin/login` 登录，在后台“访问控制 → 成员管理”里给同事建账号（口令至少 12 位）。默认成员可阅读、收藏、标记领取并反馈。成员站禁止匿名访问，隐藏 RSS 入口并关闭 MCP。用 IP 或别的地址打开会被拒绝。

5. 把 `.env` 里的 `COLLECT_ENABLED`、`MODEL_CALLS_ENABLED` 改成 `true`，`$C up -d` 生效。这两项是服务器的上限，之后的开关都在后台：
   - 后台“设置 → 运行开关”随时暂停、恢复采集和模型调用（15 秒内生效，不用重启）。先暂停采集，到“采编模型与评测”里添加服务商、测试通过、整体切换，再恢复采集。暂停模型调用时，要调用模型的工作排队等待，恢复后自动继续，不算失败。
   - 后台“设置 → 向量服务”填事件归组用的向量服务（例如硅基流动 bge-m3），密钥加密保存。
   - 后台“资料 → 政策文件库管理”粘贴原文网址导入政策文件，或一键导入首批种子；抽取有误的可以隐藏、删除或重新抽取。
   - 上线当天按“备份”一节手动做一份并演练恢复。

6. 钉钉工作台（选填）：同事在钉钉工作台点开本站，用钉钉身份自动登录。
   - 在 [钉钉开放平台](https://open-dev.dingtalk.com) 用企业管理员账号创建“企业内部应用”，添加“网页应用”能力：应用首页地址和 PC 端首页地址都填站点地址（`SITE_URL`）。
   - “权限管理”里开通“通讯录个人信息读权限”（免登要读本人的 userid 和姓名）；“开发配置 → 服务器出口 IP”填这台服务器的公网 IP，不在白名单里时钉钉会拒绝换身份。
   - 把企业的 CorpId、应用的 Client ID（AppKey）和 Client Secret（AppSecret）填进 `.env` 的 `DINGTALK_CORP_ID`、`DINGTALK_APP_KEY`、`DINGTALK_APP_SECRET`，`$C up -d` 重建 api 后生效。
   - 发布应用并设置可见范围。本企业的人第一次打开时自动开一个成员账号（只能从钉钉登录，没有密码），名字跟着钉钉；后台“成员管理”里可以停用。离开企业以后拿不到钉钉的免登授权，也就进不来，已经登录的会话最长 7 天后失效。
   - 登录失败时看 api 的日志：`dingtalk sign-in refused` 一行带着钉钉给的错误码和原因。

7. 投标商机（国网附件自动解析、其他招采平台公告、要素抽取、资质比对与钉钉信息表推送，说明见 `modules/opportunities/README.md`）：
   - `.env` 填 `OPPORTUNITIES_FETCHER_URL=http://sgcc-fetcher:8000` 和 `OPPORTUNITIES_FETCHER_TOKEN`（`openssl rand -hex 24`）；国内服务器再填 `APT_MIRROR`、`PIP_INDEX_URL` 指向镜像。`$C build` 会一起构建采集服务镜像（系统 Chromium，约 600 MB），`$C up -d` 启动 `sgcc-fetcher` 容器，只在内网。
   - `DINGTALK_PUSH_ENABLED` 改成 `true`，然后在后台“商机 → 投标商机 → 推送群”添加钉钉群：在群里添加“自定义机器人”，安全设置选“加签”，把 Webhook 和密钥填进去，选这个群要的业务方向、来源平台和提醒人，保存后如需测试，先确认目标群。“测试”会真的向该群发消息，不会 @ 成员。普通商务群每天 08:30、17:30 发送盲投信息表，无新增且无临期时跳过。
   - 分片区推送可在“访问控制 → 片区与订阅”套用安徽、西北或云南，调整省份、负责人、业务方向、内容类型。每天的早报片区不可重叠，每周一 08:30 的管理周报允许跨区。先点“预览，不发送”检查近 7 天样本，勾选启用后再次核对接收方并写明原因。新启用或修改省份、方向、收件群、内容范围与周期后只推新发现的内容。仅改名、调整负责人或个人提醒时保留待发内容。按北京时间运行。
   - 发群消息时，在“投标商机 → 推送群”添加加签机器人，勾选“片区早报或管理周报”，再回片区绑定。每个机器人只能启用一次。更换群机器人、群停用后重开或切换用途后，必须回到片区重新预览确认，才会恢复发群。切换群用途会停止原模板。群成员名单由管理员核对，系统按配置的负责人去重，无法读取实际群名单。地点不明或同时命中多省的项目不进片区简报。
   - 个人消息使用免登企业应用的[机器人单聊接口](https://open.dingtalk.com/document/development/chatbots-send-one-on-one-chat-messages-in-batches)。在钉钉开放平台启用应用机器人，发布到接收成员可见的范围并开通单聊发送权限。机器人编码默认取应用 AppKey，可在服务端设置 `DINGTALK_ROBOT_CODE`。成员先用钉钉进入本站，后台选择已关联的成员，勾选“向负责人推送个人订阅”。服务端配置存在不代表机器人权限已经通过验证。个人订阅、片区群和商务群共用 `DINGTALK_PUSH_ENABLED=true`，开发环境保持关闭。
   - 成员在“我的 → 钉钉订阅”选择每天或每周一，可自主选省份、地市区县和供电单位，按业务词、客户和专业收窄范围。“只看这些客户”只筛选已有范围，新增“关注客户项目和动态”可主动跨区关注。更改个人监控时保留片区内尚未发送的匹配项。按片区安排时只收管理员分配的内容。地市、单位和客户依靠文本匹配，多个名称用顿号分开。电力资讯包含关注的客户动态、竞对动态和市场公告。结果公告按提取到的单位匹配，候选公示与正式中标分别展示。近 7 天试算不发送，实际推送还会按群和历史批次去重。切换监控范围后不补发存量。
   - 需要新增来源时，从“钉钉订阅 → 申请新信源”提交公开栏目、RSS 或公众号文章地址。每人 24 小时至多 5 条，待审至多 10 条。提交不会访问网址。管理员从“片区与订阅 → 信源申请与商机进度”关联启用的信源。尚未接入的，先核实授权，点“新建并试抓”，核对类型、选择器、招标或中标标签和实际返回，创建后返回审核。公众号需配置已有的授权采集渠道。成员查看处理结果后可加入关注，确认频率并保存。页面仅按已入库且可见的资料匹配。
   - 商机详情或钉钉简报中的“认领与进度”按标包记录负责人。成员可在“我的商机”登记跟进、投标和中标或失标，登记错误可撤回，原记录保留。其他成员只能看到当前负责人及阶段。管理员可查团队进度、释放未结案的认领并记录原因。个人关注与团队认领相互独立。17:30 只提醒 48 小时内到期的明确相关项目，认领后转给当前负责人，已投标或结案不再提醒。暂停个人消息优先，不影响群消息。
   - “片区与订阅”按近 30 天统计钉钉受理、失败、结果不明、打开、收藏和个人关注。受理只表示接口接受，打开率按有成员打开过的受理消息计数。回执不明不自动重发。简报记录保留 180 天，按账号保存偏好。个人链接只允许本人打开，群链接限已登录的公司成员，页面按当前可见性读取。
   - 资质证书来自宜搭。管理员可在“成员管理”授予商务维护角色，由商务人员用自己的工作台录入人员证书和业绩。
   - 后台“采编模型与评测”给“投标商机”一步选模型（筛选、抽要素和比对资质都用它）；没选时用 `.env` 的默认模型。
   - 第一次采集时列表上已有的公告只入库、不推送；之后每 20 分钟看一次列表，新公告约 5 到 10 分钟后推送。

### 更换大模型服务商

一个服务商额度用完或要换一家时，不需要改代码，也不需要登录服务器：

1. 后台“采编模型与评测” → “模型服务商” → “添加服务商”。任何 OpenAI 兼容的接口都行：选一个常用服务商自动填地址（也可以手填），再填标识、模型名和 API 密钥。需要时展开的字段：额外请求字段（JSON，如关掉推理 `{"enable_thinking": false}`）、推理额度（推理模型额外的输出 token）、是否支持 JSON 模式、能否看图。
2. 在列表里点这一行的“测试”（一次很小的真实调用，确认地址、密钥和余额都可用）。
3. 到下面的“更换模型服务商（整体切换）”，选它，点“全部步骤切换”。也可以只给某几步换，比如精选评分换一家、其余留着。
4. 之前因为余额不足而处理失败的内容，到后台“运行”页点“全部重新处理”。

页面里的服务商保存在数据库的 `model_providers` 表，**密钥用 AES-256-GCM 加密，加密密钥由服务器的 `SESSION_SECRET` 派生**：页面保存后看不到密钥，只显示最后 4 位；备份和数据库拷贝里只有密文；每次添加、修改、停用、删除都写进审计记录（不含密钥）。

- **`SESSION_SECRET` 不要随便换**：换了以后已保存的密钥全部打不开，列表里会显示“需重新填密钥”，要逐个重新填一遍。
- 停用的服务商不会被调用，正在用它的步骤回到各自的默认模型；有步骤在用的服务商不能删除，先把那些步骤切走。
- api 里的改动立即生效，worker 最多 30 秒内跟上。

不想让密钥进数据库的话，也可以放在 `.env` 里：用 `MODEL_PROVIDERS` 登记（密钥只写变量名，另起一行写密钥本身），改完重启 api 和 worker。这样登记的服务商页面上只能看和测试，不能改：

```bash
SILICONFLOW_API_KEY=sk-…
MODEL_PROVIDERS=[{"key":"sf-deepseek","model":"deepseek-ai/DeepSeek-V3","baseUrl":"https://api.siliconflow.cn/v1","apiKeyEnv":"SILICONFLOW_API_KEY"}]
```

写错时站点照常运行，只是这些模型不加载：页面会用红字写出哪里不对，api 和 worker 日志里有 `MODEL_PROVIDERS ignored`。可选字段同上（`extra`、`reasoningTokens`、`jsonMode`、`vision`）。

所有自定义模型都算在默认模型服务（`llm`）名下：共用它的调用上限（后台“设置”里调）和欠费告警。

只改 `.env` 里的 `LLM_BASE_URL`、`LLM_API_KEY`、`LLM_MODEL` 也能换默认模型，但精选评分和周报月报在站点配置里指向了 DeepSeek 的预设，不会跟着变，要在后台单独切换。换模型后精选门槛需要用标注样本重新校准（`docs/selection.md`）。
### 通知目的地

飞书报告推送需要同时在 `.env` 设置 `FEISHU_CONTENT_PUSH_ENABLED=true` 和报告群机器人的 `FEISHU_REPORT_WEBHOOK_URL`，并在数据库启用报告目的地。总开关只接受小写 `true`，配置地址和总开关不会自动启用目的地。修改 `.env` 后要让 worker 重新加载配置；Docker 部署在项目目录执行 `docker compose up -d --force-recreate worker`，非 Docker 部署重启 worker。启用后只推新发布的当期报告。

worker 启动时调用 `ensureContentTargets()` 建立默认目的地；报告群的键是 `feishu-reports`，新建时关闭，已有设置不会被覆盖。以下命令在项目目录执行，通过 worker 的数据库配置操作，不发送 webhook。先查询：

```bash
docker compose exec -T worker node --input-type=module -e '
import { listTargets } from "./packages/backend/src/admin/settings.ts";
import { closeDb } from "./packages/backend/src/db.ts";
try { console.log(await listTargets()); } finally { await closeDb(); }
'
```

如果列表中没有目标，先启动 worker 完成初始化，再查询。启用报告群：

```bash
docker compose exec -T worker node --input-type=module -e '
import { setTargetEnabled } from "./packages/backend/src/admin/settings.ts";
import { closeDb } from "./packages/backend/src/db.ts";
try { console.log(await setTargetEnabled("feishu-reports", true, "启用报告推送", "operator")); } finally { await closeDb(); }
'
```

把原因和操作者改成实际值；`reason` 必须有非空内容。关闭时把 `true` 改为 `false` 并填写关闭原因。目标不存在时返回 `null`。重复开启会保留原来的 `enabled_at`；关闭后重新开启会刷新该时间。每次对已有目标的操作都会写审计，动作分别是 `notify.enable` 和 `notify.disable`。

再次运行查询，确认目标的 `enabled` 和 `enabled_at`；再查询审计记录，确认操作人、原因、前后状态及动作：

```bash
docker compose exec -T worker node --input-type=module -e '
import { auditHistory } from "./packages/backend/src/audit.ts";
import { closeDb } from "./packages/backend/src/db.ts";
try { console.log(await auditHistory("notify-target:feishu-reports")); } finally { await closeDb(); }
'
```

非 Docker 部署在项目目录把以上命令的 `docker compose exec -T worker node` 换成 `node --env-file=.env`，并确保 `.env` 中的 `DATABASE_URL` 指向该站数据库。其他目的地用同样方法操作：飞书内容主群 `feishu-content-main`、镜像群 `feishu-content-mirror`，钉钉内容群 `dingtalk-content-main`；查询审计时也替换 `notify-target:` 后面的键。钉钉还需设置 `DINGTALK_CONTENT_PUSH_ENABLED=true` 和 `DINGTALK_PUSH_WEBHOOK_URL`，机器人启用加签时设置 `DINGTALK_PUSH_SECRET`。

### 更新

#### 天枢AI资讯 · 公司内部阅读与商机中心（2026 年 12 月 15 日）

- 成员站默认精选在分组和分页前分开招采，主动选“招采申报”、原有标签链接和全部动态仍可查看。既有评分、选稿、推送、简报和采集均不变。
- “电力专业”沿用 `/trends` 和原有专业标签。近 30 天有报道的方向按近 7 天的去重事件量排列，收藏沿用账号收藏。后台频道设置保留已有自定义文字。若此前自定义过“行业热点”，请在后台“频道设置”核对标题和介绍，按需改名或恢复默认。
- 商机中心的“匹配项目”沿用 `/opportunities`，“市场公告”沿用 `/procurement`。仅在成员站按原始文章编号关联相关和待确认项目。资质初筛不能替代核对公告。
- AI 前沿的“电力相关”按标题或摘要关键词匹配，和原有来源分类可以重合。网页端只分享 `site/site.ts` 中认可来源的原文，带凭据或未知查询参数的链接不提供分享按钮。外部访问权限不变。
- 后台“访问统计”复用现有路径和北京时间访问日统计栏目回访，不记录关键词，最多使用近 180 天明细。改版前的行业热点和招采申报分别沿用电力专业、市场公告的路径，跨版本比较时注意用途变化。
- 无新增迁移和环境变量。API、网页和 worker 使用同一版本，回退时保留原收藏表。

**2026 年 12 月 16 日 · 营销监控与商机进度**。备份后执行 access 的 0120 至 0123 迁移，再更新 api、web 和 worker。新表保存成员申请和跨期进度，不随简报清理。原有片区、群、个人偏好保持原值。历史业务方向从已筛选项目中补齐，不改变公司的筛选标准。招采解析器升级到第 3 版，后台分批重新核对存量公告，部分南网“中标公示”会按正文标题改归候选人公示。只用已入库正文，不会触发付费请求。重新抓取时，仅对同一公告内分标、包号、子包和项目名均相同且前后唯一的标包保留原编号。无法唯一核对的项目需人工确认。回退时保留新表。旧版不会处理认领和个人监控，回退前暂停受影响的订阅以避免范围变化。

**2026 年 12 月 15 日 · 片区与订阅**。备份后先执行模块迁移 0117、两份 0118、0119 和 0170，再更新 api、web、worker。原有群默认继续使用盲投表。新片区没有预设负责人，需在后台明确启用。回退应用可保留新表和列。若已配置片区专用群，回退前须先停用这些群，避免旧版按普通商务群发送。

**2026 年 12 月 15 日 · 采集修复和只读巡检**。先备份，通过 setup 运行模块迁移 0168，再一同更新 api、web、worker 和 sgcc-fetcher。新采集镜像含 antiword、Poppler、Tesseract 和简体中文语言包，旧镜像不具备扫描件识别能力。后台把读取失败与原表缺字段、无法唯一关联分开显示。OCR 和流程图提取仅供检索，金额、资格、签章仍以原件为准。详情请求超时后，国网固定格式的通用资格和时间可以从原文恢复，保留供应商回执。业务恢复不证明已收费或未收费。

- 管理员在成员管理页创建、复制和撤销 [Muse 只读监控凭证](muse.md)。监控只返回汇总，不开放后台或会员数据。未生成凭证时接口拒绝访问。
- 生产网络不能稳定读取的 7 个政府采购检索、4 个国际能源网栏目和两路海外 RSS，由已获准访问生产的工作站运行 `node scripts/relay-listings.ts`，每 15 分钟检查一次是否到期。使用已配置的 SSH 别名 `e-ai-production` 通过标准输入调用 worker 内的 `scripts/receive-listing.ts`。没有对外上传接口，不传 Cookie，不重试拒绝访问。服务器复查开关、白名单、原网址、时间、大小与采集间隔，经常规解析、时效判断和去重后入库。每轮至多查询一个政府采购栏目。工作站休眠或断网超过预留的 30 分钟，服务器恢复自行采集，失败仍会显示在后台。切换常在线工作站时先停旧计划，避免重复查询。
- 已部署站点的信源种子不会覆盖自定义值。国际能源网 news、item、tegaoya 的原配置若仅用详情页的 `p.source b` 取日期，可移除该 detail 规则，在列表使用 `.prompt i`。先核对线上配置再调整。

**2026 年 12 月 15 日 · 天枢AI资讯**。备份后运行 setup，发布 api、web 和 worker。新增迁移 0116 和 0308。原成员均为普通成员。管理员在登录页点“管理员入口”，登录后先看“运行总览”，各路 AI 同步会列出核验时间、写入时间、下次计划和失败原因。采集暂停或超过 24 小时未核验时，请先检查后台设置、任务记录与来源状态，不要重复提交付费请求。

- 成员管理中可改为商务维护或资料编辑。前者维护投标匹配条件，后者提交政策链接、发布新研报。已收录的研报只能由管理员修改。工作台在侧栏或手机“我的”页。两种角色均无后台权限，撤销角色立即阻止后续编辑。
- AI 前沿只显示动态。模型榜、重置监控、免费额度各有独立入口，旧链接自动跳转。点击外部链接不会自动记为到账。仅记录账号、活动标识及标记时间，按活动周期刷新。研报库会区分机构研报和研究动态。
- 更新云南发改委和生态环境厅共四个目录。政府采购网的七个检索源使用 HTTPS，配置 `_aihot.minimumIntervalMinutes` 防止动态调度把受限来源提速。初始化不会覆盖已有配置。升级时保留自定义字段，按以下清单核对并分时安排下次抓取。
  - `web-yn-fgw-xmpf`、`web-yn-sthjt-fslxmslqk`、`web-yn-sthjt-fslnpzxmgs`、`web-yn-sthjt-pzxmgs` 的 `url`、`itemSelector` 和 `allowUrlPrefixes` 按 `industry/sources.json` 更新。
  - `web-ccgp-search-ah`、`web-ccgp-search-gs`、`web-ccgp-search-nx`、`web-ccgp-search-yn`、`web-ccgp-search-sbd`、`web-ccgp-search-bkq`、`web-ccgp-search-zhgd` 保留查询条件，协议改为 HTTPS，`interval_minutes` 与 `config._aihot.minimumIntervalMinutes` 均设为至少 360。上游限流时不要集中试抓。
- 商务维护与后台保存投标条件时校验同一版本。资料编辑账号每滚动一小时可提交 20 条新的政策链接，自动跳过排队中、成功导入及 24 小时内已提交的链接。需要重新抽取时由管理员在政策文件库管理中操作。
- 本站保留网页后台。合并上游前检查管理账号与会话表、成员登录、管理员登录、CSRF、后台导航以及网页和接口分容器代理。公众号使用 `WECHAT_FEED_URL` 接入，没有配置时不启用相应信源。

**2026 年 12 月 15 日 · 业务收藏**。商机、招采、政策和研报共用已有的成员收藏，不需要迁移。商机按项目定位，招采公告、政策动态和研究动态沿用资讯的收藏标识。收藏页读取时核对政策文件、研报和项目是否可见。隐藏、撤回或删除的内容不展示标题和摘要，原有收藏占位可以移除。

**2026 年 12 月 15 日 · 成员收藏和 AI 前沿**。备份数据库后运行 setup，再依次更新 api、web 和 worker。迁移 0115、0305 至 0307 只增加表和索引。个人收藏只存账号、条目标识和收藏时间，不迁移其他站点或浏览器的收藏。内容下架后收藏只剩可移除的占位。

- 成员站启用采集后自动同步 [公开接口](https://aihot.news/api/v1/agent) 的精选、模型价格榜和近期额度变化。首次完整拉取精选后才显示动态，后续根据游标同步修改与撤回。模型和额度遵守缓存有效期，限流按 Retry-After 延后。后台任务名为 `frontier.sync`，各来源上次检查时间、下次检查时间和失败类别在 `frontier_feeds` 表。超过 24 小时没有验证的数据自动隐藏。
- 仅限同一组织内部使用。页面直达原始发布者，机器响应保留溯源信息。数据不进电力精选、日报、公开 API、RSS 或 MCP，不参与模型加工。遵循[公开使用规则](https://aihot.news/terms)，对外提供服务前需另取得书面授权。

**2026 年 12 月 15 日**。先备份数据库并保留上一版镜像，停止旧版 worker、web 和 api 再运行 setup。回退时需同时恢复数据库和镜像。

- 成员导航自动隐藏暂无内容的栏目，原地址仍可访问。投标商机默认按截止时间排列，已截止项目及发现超过 21 天仍无明确截止时间的项目可展开查看。删除推送群保留已发送的信息表。
- 上游移除了 `DAJIALA_KEY` 对应的公众号采集器，旧 `mp_account` 信源不会再通过它拉取。需要继续采集的站点按信源配置接入 `WECHAT_FEED_URL`，升级不会自动修改信源。
- 上游迁移删除旧版飞书管理员身份字段、信源 `first_party`、事件的 `action`、`frame` 和 `latest`、事件摘要的 `latest`、事实 `version`、投递和回执的 `origin`、报告的 `model` 和 `origin` 及精选记录的 `visible_at`。这些列的旧值将丢失。成员账号、钉钉登录和推送群配置保留。

**2026 年 10 月 31 日的引擎同步**有三个数据库迁移（`0090`–`0092`），照下面的命令更新时 setup 会跑它们：信源多一列可选的类别 `selection_class`，反馈多了 `kind`（类型）和 `idea`（归入的建议）两列，都可以为空，旧数据不用改。没有必填的新环境变量。要注意的变化：

- **`industry/selection.ts` 多了 `classes` 和 `browseFloor`**，见 [精选与校准](selection.md#门槛industryselectionts)；自己改过这个文件的，合并时补上这两项，不补通不过类型检查。
  - `classes`：信源类别和它的门槛下限。后台“信源”页可以给官方信源选一个类别，门槛抬到不低于类别的数，只抬不降；不选类别的信源和原来一样。
  - `browseFloor`（默认 40）：浏览“全部动态”（网页列表，`/api/v1/items` 和 `/api/v1/agent/latest` 的 `mode=all`，MCP 最新列表的 `all`，“全部动态”RSS）只出平均分不低于它的资料，没评上分的照常出；带搜索词时仍搜全部。想和原来一样全部列出，设成 `0`。
- **告警**：
  - 新增“大量信源抓取失败”：开着采集时，最近一次抓取失败的信源不少于 50 个、且占最近抓取过的信源 15% 以上，按“读者受影响”一级告警，多半是服务器连外网的线路或代理断了。
  - 选填的 `WEBHOOK_HUB_URL`、`WEBHOOK_HUB_KEY`（协议见 `.env.example`）：配好后（还要 `FEISHU_INTERNAL_ENABLED=true`），“读者受影响”和“今天要处理”两级的告警先交给你自己的自动处理服务，交出去 1 小时（读者受影响）或 3 小时（今天要处理）后还没恢复，或者同一个问题一天里第三次交出去，才发给你；只有你能处理的（比如模型服务拒绝调用、要核对账号或额度）照常立刻发。09:00 的系统日报被它收下就不再发给你。发给你本人的消息也先交给它的 `/tell`，没收下再走飞书。超过 30 分钟送不出去，会告警“自动处理暂时接不到任务”，这期间告警直接发给你。不配置就和原来一样。以前代码里读过、没写进文档的 `AGENT_WEBHOOK_URL`、`AGENT_WEBHOOK_KEY` 不再读取，请求格式也换了，用过的照 `.env.example` 改。
  - 告警群机器人（`FEISHU_ALERT_WEBHOOK_URL`）一次只发一条，等上一条有答复或失败后再隔 600 毫秒发下一条，不会超过飞书自定义机器人的频率限制。
  - 飞书报告推送默认关闭，启用方法见[通知目的地](#通知目的地)。日报卡片列出要闻、看点和快讯的简短摘要及原文入口，超长时按新闻条目拆卡。每张卡片都提供「阅读完整报告」按钮。
- **模型服务拒绝调用后的暂停**：拒绝之前已经发出的请求后来成功了，不再解除暂停（它可能用掉了最后的额度），只有拒绝之后发出的请求成功才解除。拒绝时也不再顺手删掉其他模型一天前已经过期的暂停记录：两个模型同时被拒会互相等对方的行锁，死锁后丢掉那次拒绝；过期的暂停本就不再生效，留在 `settings` 里，等那个模型下一次调用成功时删掉。
- **图片**：网页上的图片先给 AVIF（`<picture>`，不支持的浏览器照旧用原来的格式）。AVIF 版本由 worker 在后台按需生成，比原来的格式小一成以上才保留，生成好之前先返回原来的格式；图片缓存会多占一些空间。源站拒绝或已删除（401、403、404、410）的图片，失败结果缓存 6 小时，不再每分钟回源。
- **备份**：每个文件只上传一次，放在一个前缀下（见下方 [备份](#备份)）；原来每天都传一份到 `daily/`、周日和每月 1 日再各多传一份。按前缀设过过期规则的，核对一下。没有附件时只传 `.dump`，不再生成空的文件包。
- **反馈后台**：反馈可以标类型（BUG、建议、提问、其他）；建议可以归入一个建议名，同一个需求用同一个名字，“建议池”按提出人数排序。

新增选填的 `PRIVATE_FEED_HOSTS`：信源订阅或列表地址用自建在内网的服务（比如 RSSHub）时，把它的主机名写进去，不必再打开整站的 `ALLOW_PRIVATE_NETWORK_FETCH`，用法见 [信源](sources.md)。不设置时行为不变；无需数据库迁移。

周报、月报的周期内，应有日报齐全且原始正文条目全部为空时，自动跳过该期，避免每半小时重复报错；归档里不会新增空周报或月报。首个周期从全站最早日报开始检查；没有可汇总条目时，若缺失日报、原有条目后来无法公开或正在人工更正，仍保留原有错误。无需数据库迁移或配置修改，升级后下次定时检查生效。

正文原生视频修复会为已有可用视频补播放控件，并去掉空播放器，不写回文章、不调用模型。旧版清洗时已经丢弃的媒体地址无法从存档恢复；升级不批量重新抽取，已有成功正文会跳过抽取，内容哈希相同时重新抽取也可能保留原 HTML。后续新正文按[信源说明](sources.md)保留原生视频，文件继续由浏览器直连原站，签名地址可能过期。

正文插图里的内嵌 SVG 图改为保留原站写的文字说明（见[信源说明](sources.md)），只作用于之后抽取的正文；已存的正文不变，升级不批量重新抽取。

先按下方 [备份](#备份) 一节备份。构建完成后停止旧服务，再运行迁移和新版服务：

```bash
git pull
docker compose build
docker compose stop api worker
docker compose run --rm setup && docker compose up -d
```

迁移成功后再启动服务；迁移失败时先查看错误，不要继续启动。使用 HTTPS 配置的站点继续保留 `--profile https`。旧的 API 和 worker 要在迁移前停下：迁移可能删表删列，旧代码还在跑会出错；正常关闭 worker 会等进行中的付费调用收尾（最长三分多钟）。非 Docker 部署也按“备份、构建、停止 API/worker、迁移（`scripts/migrate.ts`）、种子数据（`scripts/seed.ts`）、启动”的顺序更新。

新迁移遇到长期占锁会报出文件名和等待超时，先处理占锁事务，再重跑 setup，不要跳过迁移或改写迁移账本。并发索引创建中断可能留下无效索引：核实报错中的对象后，用 `DROP INDEX CONCURRENTLY <索引名>` 清理该失败索引再重跑；有效但定义不同的同名索引须先核对差异。这些保护不改变上述 Docker 更新顺序，跨旧版本升级仍可能执行历史上的破坏性迁移。

下面按时间从新到旧列出每次更新要注意的事。

#### 招采申报与内部站阅读体验（2026 年 11 月 26 日）

没有新增必填环境变量。新增一个迁移 `modules/tender/migrations/0130_tender_facts.sql`（建表，不改已有数据），按上面的步骤等 setup 跑完即可；
新模块 `modules/tender` 已列进 `site/modules/` 和 `Dockerfile`，自己维护 Dockerfile 的站点照着加一行 `COPY modules/tender/package.json modules/tender/`。
上线后 worker 每 2 分钟给已有的招采类资料认一批要素，几分钟内 `/procurement` 和条目页的“标讯要素”就有内容；不调用模型，不花钱。

内部站（装了 `modules/access`）的浏览器端改为正常的站内跳转：点链接、切筛选、按返回不再整页重载和白屏，返回时回到原来的位置；
退出、换人、会话被撤销和从往返缓存恢复时仍会立刻核对并跳到登录页，浏览器里仍不保存收藏、已读、搜索记录和页面快照
（返回位置只在当前页面的内存里，换一个页面文档就清空）。成员名、修改密码和退出登录从每页顶部移到桌面侧栏底部和手机“我的”页顶部。
#### 本站：投标商机读出嵌在 Word 里的需求一览表和专用资格要求

没有迁移，没有新的环境变量。**采集服务改了，要一起重新构建 `sgcc-fetcher` 镜像**（`$C build`，不能只构建 api）。

- 需求一览表嵌在 Word 公告里（“插入对象”）或直接做在 Word 正文里的，现在也能拆出项目；以前这类公告只能按整份公告判断，多数成了“待确认”。
- 认得“工程项目名称”“合计最高限价”“采购申请标识”+物料列的物资清单，以及“投标人专用资格要求”两行表头下的各小列（按“列名：内容”记进资质要求）；物资清单按包合成一条时，名称用工程项目名称。
- 合并区域里每格都填了同样值的（常见“/”）不再整张表拒绝；“0.000_ ”这类带空白占位的数字格式和纯日期格式不再报“未解释”。
- 已经抓过的公告不会自动按新规则重解析：在后台对它点“重新抓取”，或者成批把还没截止、当时没找到需求表的公告重新排队（会重新下载附件、筛选、抽要素和比对，每份几次模型调用）。比对规则版本加一，还没截止的项目会重比。

#### 本站：投标商机导出改成 Excel、要求去掉套话、匹配度修正

没有迁移，没有新的环境变量，按上面的顺序更新即可。

- 导出从 CSV 改成 `.xlsx`（地址 `/api/site/opportunities/export.xlsx`，原来的 `export.csv` 不再有）：14 列，表头冻结、可筛选、自动换行，项目名点开是详情。
- 资质、业绩、人员三列不再列每份公告都有的套话（有效许可证、国家强制认证、产品试验报告）和“见附件”的指引；招标方没写具体要求的显示“见采购文件（需下载）”或“公告未写明”。
- 匹配度：资质台账当作完整清单，要求点名的资质台账里没有就算不满足；各公司结果一样时不再给建议主体（以前会按名字排序挑出第一家），一条都没满足的显示“资料不足”。**升级后还没截止的项目会按新规则全部重比一遍**，有相关或待确认项目的公告每份一次模型调用（上一轮约一千次），每 5 分钟一批，期间列表和信息表的匹配度会暂时显示“待比对”。

#### 本站：投标商机按商务部需求调整（早晚两期信息表、资质业绩人员要求与匹配度、我司资质从宜搭同步、来源按平台分）

新迁移 8 个（`modules/opportunities` 的 `0160`–`0167`），按上面的顺序**先停 api 和 worker** 再跑 setup：

- `0160`–`0162` 删掉不再使用的三列：`opp_push_groups.realtime`、`opp_push_groups.digest`（推送群的“实时推送”“每日汇总”选项）和 `opp_notices.pushed_at`（实时推送处理完的时间）。这三列的值会丢掉，不影响其他数据；回退到旧版本需要先恢复备份。
- `0163`–`0166` 加列，都是可空或常量默认值，不改已有数据：`opp_pushes.items`（一期信息表列了哪些项目）、`opp_items.match`、`opp_items.match_key`（和我司资质的比对结果）、`opp_notices.match_failures`。
- `0167` 新建 `opp_company_quals`（从宜搭同步来的资质）。

行为变化：

- **不再实时推送，也不再有 8:30 的每日汇总**，改成每天 08:30、17:30 每个推送群一期“盲投信息表”：列出这个群还没收到过的项目，每个项目固定几项要素（采购人、地区、限价、时间、资质 / 业绩 / 人员要求、匹配度、来源、详情链接），附站内表格页（可导出 Excel）和 48 小时内截止的提醒。升级前已经实时推过的公告不会再进信息表；第一期会列出升级前已筛出、最近 7 天发现、还没推过的项目。原来存的每日汇总记录留在 `opp_pushes` 里，不再读取。
- 推送群的“来源”改成按平台选：国网电子商务平台、国网电工交易专区，以及其他招采平台按信源名拆开的各个平台（南方电网供应链、中国电建阳光采购网……）。**原来勾了“其他招采平台”的群，升级后这一项不再生效**（后台显示为“旧选项，请改选具体平台”）：请编辑这个群，取消它并勾上要的平台，或者都不勾表示全部来源。
- **我司资质从宜搭同步**（只读）。要做的事：
  1. 钉钉开发者后台：给站点免登用的企业内部应用（`DINGTALK_APP_KEY` 那个）在“权限管理”里开通“宜搭表单数据读权限”（`Yida.Form.Read`），只开读权限。
  2. 宜搭：在应用“应用设置 → 部署运维”里取应用编码和应用秘钥；选一个能看到“资质/荣誉台账”全部数据、不会离职调岗的账号，在钉钉管理后台“通讯录”里查到他的 UserID。
  3. 服务器 `.env` 填 `YIDA_APP_TYPE`、`YIDA_SYSTEM_TOKEN`、`YIDA_USER_ID`、`YIDA_QUALIFICATION_FORM`（台账表单网址里的 `FORM-…`），重启 api 和 worker。
  4. 后台“商机 → 投标商机 → 我司资质”点“试读”，确认名称、所属公司、有效期三个字段认对了，再点“立即同步”。之后每天 07:30 自动同步，失败原因显示在同一处。
- 人员证书、业绩和其他在同一处手填，每行“公司：内容”（例如“博创：一级建造师（机电） 3 人”）。比对按集团下各公司分开，给出建议投标主体。有相关或待确认项目的公告每份多一次模型调用（“投标商机”一步，受付费回执和预算熔断管），资质会和公告一起发给模型服务；还没截止的项目会在之后几轮里逐步补上匹配度。比对结果只有登录后能看到。
- 列表和推送都不再显示筛选理由（“推荐理由”）；改为显示资质、业绩、人员三行和匹配度。
- 无需新的环境变量；`DINGTALK_PUSH_ENABLED` 照旧是推送的安全阀。

#### 本站：投标商机推送群（多个钉钉群、按方向和来源选配、@ 提醒人）

新迁移 1 个（`modules/opportunities` 的 `0159`：新建 `opp_push_groups`，不改已有数据），按上面的顺序等 setup 跑完即可。

- 钉钉群机器人不再写在 `.env` 里，改到后台“商机 → 投标商机 → 推送群”添加：每个群自己选推哪些业务方向和来源、要不要待确认、实时推送和每日汇总，以及提醒人（姓名、手机号、关注的方向，消息里有这些方向的项目时 @ 他）。
- **升级后原来的群收不到推送，直到在后台把它加回来**：把原来 `.env` 里 `DINGTALK_ROBOT_WEBHOOK`、`DINGTALK_ROBOT_SECRET` 的值填进“添加推送群”，保存后点“测试”，然后从 `.env` 删掉这两项。新加的群只实时推加上之后发现的公告，之前的不补发，每日汇总照常列出 3 天内截止的。
- 安全阀照旧是 `DINGTALK_PUSH_ENABLED=true`。
- 提醒人的手机号存在库里，只有管理员在后台看得到；上线前请运营方确认隐私说明里是否要写明。

#### 本站：投标商机（合并招标商机，补全限价、资质、业绩和时间）

新迁移 4 个（`modules/opportunities` 的 `0155`–`0158`：`opp_notices` 加公告正文、抽出的要素、抽取失败次数和来源名称四列，都带常量默认值，不改已有数据），按上面的顺序等 setup 跑完即可。采集服务镜像要重新构建（`$C build`）。

- 项目商机改名“投标商机”，原来的“招标商机”频道并进来：信源里打了“招标”“招标计划”标签的资料一条当一个项目，和国网的项目一起筛选、推送；中标、成交、候选人公示、更正、终止这类不收。侧栏少了“招标商机”一项，旧地址 `/tenders` 永久跳到 `/opportunities`；后台“频道设置”里不再有它，以前在那里改过的招标商机文字不再读取。
- 有相关或待确认项目的公告会多一次模型调用，从公告正文抽预算、截止时间、资质业绩要求（原话核对不上的去掉），推送和页面据此补全。其他平台的资料按每批 60 条筛选，第一次运行时最近 7 天的资料只入库不推送。
- 国网物资招标的货物清单不再一行一个项目，按分标+包合成一条。已经解析过的国网公告要用新规则重新解析时，在后台对它点“重新抓取”。

#### 本站：天枢招采供数

新增 `modules/tenders`，仅给独立的天枢应用提供带令牌的内部接口；原有“招标商机”频道保留。迁移 `0140`–`0143` 新建招采登记表、索引和输入快照字段，不删除已有数据；已有采集正文和模型凭据继续由原平台管理。

- 设置 `TENDERS_FEED_TOKEN`（至少 32 位随机值），天枢的 `AIHOT_FEED_TOKEN` 使用同一值。未设置时接口不开放、该模块的定时任务不运行。
- 可选 `TENDERS_MODEL`；模型调用仍走原有回执和预算熔断，不能单独绕过 `MODEL_CALLS_ENABLED`。只把产品关注词推给原平台，不传公司资质和业绩。
- 新模块只使用线上已配置的招采信源，不自动启用停用信源。首次登记最近 30 天发现的资料，正文晚到及修订会生成新的同步版本。
- 供数接口只在容器网络内部使用，不把内部路由添加到网站公开代理中。access 守卫仅允许三个精确路由交给模块验证 Bearer 令牌，普通成员或管理员 Cookie 不能代替令牌。
- 部署前备份数据库和配置，按上面的更新流程执行；回退应用版本时保留新增表，不删除迁移账本。详细协议见 [招采模块](../modules/tenders/README.md)。

#### 本站：项目商机（国网附件解析、业务筛选、钉钉推送）

新迁移 5 个（`modules/opportunities` 的 `opp_notices`、`opp_items`、`opp_pushes` 和两个索引），按上面的顺序等 setup 跑完即可。内网部署的 compose 多了一个 `sgcc-fetcher` 服务，必须在 `.env` 填 `OPPORTUNITIES_FETCHER_TOKEN` 才能启动（配置步骤见上文“内网部署”第 7 步）。

- 手机底栏的“商机”改为指向项目商机 `/opportunities`；“招标商机”频道仍在侧栏“频道”里（后来并进了投标商机，见上）。
- `industry/sources.json` 删掉了 4 个国网电子商务平台的 `json_list` 示范信源：门户的接口带页面脚本生成的动态参数，直接调用拿不到数据，改由采集服务用浏览器访问。已部署的库里这 4 个信源保持停用，不受影响。
- 推送默认关闭（`DINGTALK_PUSH_ENABLED=false`）。

#### 本站：访问统计与钉钉工作台免登

新迁移 4 个：`modules/usage` 的 `usage_visits`、它的索引和 `usage_daily`，`modules/access` 的 `access_dingtalk_users`，按上面的顺序等 setup 跑完即可。镜像构建要拉新模块 `modules/usage` 的依赖，`Dockerfile` 已加上对应的一行。

- **访问统计**（`modules/usage`）：成员每打开一个页面记一次（成员、页面路径、标题、时间、设备），管理员自己的不计入；后台“访问控制 → 访问统计”看每天的访问、谁看了什么、热门页面和成员活跃度，可导出。个人明细保留 180 天，之后只留每天的总量。说明见 `modules/usage/README.md`。
- **钉钉工作台免登**：选填的 `DINGTALK_CORP_ID`、`DINGTALK_APP_KEY`、`DINGTALK_APP_SECRET`，配置步骤见上文“内网部署”第 6 步。不填时登录页和以前一样。
- 隐私说明多了“访问记录”一节，账号一节写明了钉钉登录保存的信息。

#### 本站：大模型信源与收录口径、频道设置与自动话题

没有迁移，没有新环境变量。

- **收录口径**：预筛新增一条放行规则，主流厂商通用大模型的新模型、大版本、开源权重和智能体平台发布，即使不涉及电力也放行，归“大模型”；其余通用 AI 新闻照旧拦下。评分标准没改，这类条目一般进“全部动态”和行业热点频道，不一定进精选。提示词改动只作用于之后的新资料。
- **新信源**：`industry/sources.json` 新增 6 个（量子位、雷峰网、钛媒体、IT之家、极客公园、DeepSeek·新闻，见 [信源测试记录](power-sources.md)），setup 的种子步骤会把它们加进库里，已有信源不受影响。
- **频道**：后台“内容 → 频道设置”可以改三个频道的标题、介绍和筛选项（存在 `settings` 的 `channels.config`）；行业热点多了按标签热度自动更新的“热门话题”，以及“全部”分类。说明见 `modules/channels/README.md`。
- 公开接口 `/api/site/pool` 多了选填参数 `categories`（逗号分隔，一次按几类筛）。

#### 本站：频道（招标商机、政策动态、行业热点）与上游合并

没有新的必填环境变量；迁移只有上游带来的几条，按上面的顺序等 setup 跑完即可。镜像构建要拉新模块 `modules/channels` 的依赖，`Dockerfile` 已加上对应的一行，自己维护 Dockerfile 的照着加。

- 侧栏多了“频道”一节，手机底栏多了“商机”“热点”；热点榜用 `NAV.hidden` 收出导航（页面和接口照常可用），说明见 `modules/channels/README.md`。频道只读已有的公开接口，不新增表、任务或设置。
- 上游的额度用尽处理：模型服务商返回“余额不足”时，按模型暂停 15 分钟再试，不再把资料标成处理失败。**升级前因欠费失败的资料不会自动重跑**，充值后在后台“运行”页点“全部重新处理”。
- 模块接口去掉了 `responder`（告警分流）、能力的 `checkArgs` 和 `sitemap.pages`，本站模块都没有用到。
#### 界面文字中英文并排（2026 年 11 月 24 日）

没有迁移，没有新的环境变量。网页的界面文字改成中英文写在一起（为英文版准备），中文页面显示不变。`site/site.ts` 新增 `ENGLISH`：英文版上站点自己写的文案，开源版写 `export const ENGLISH = null;`，网站只有中文版。自己维护 `site/site.ts` 的站，合并时加上这一行；不加的话构建会报找不到 `ENGLISH`。

#### 后台只用管理员密码登录（2026 年 11 月 15 日）

后台不再提供飞书登录，只剩管理员密码。升级时 `setup` 自动执行两条迁移，删掉数据库里存的飞书身份（`admin_users.feishu_union_id`、`admin_sessions.auth_claims`），不用手动处理。用过飞书登录的，升级前先在 `.env` 设好 `ADMIN_PASSWORD`（至少 12 位），否则有后台页面的站点在生产环境拒绝启动；升级后用密码登录，原来的飞书登录会话自动失效。`FEISHU_LOGIN_APP_ID`、`FEISHU_LOGIN_APP_SECRET`、`ADMIN_FEISHU_UNION_IDS`、`ADMIN_EMAILS` 不再读取，可以从 `.env` 删掉，飞书开放平台上专为登录建的应用也可以停用。飞书的告警、反馈转发和内容推送不受影响。`site/site.ts` 的 `ADMIN` 为 `null`（不挂后台页面）的站点不再提供后台登录，也不再要求设管理员密码。

#### 百度主动推送（2026 年 11 月 8 日）

没有迁移。新增两个可选的环境变量 `BAIDU_PUSH_ENABLED` 和 `BAIDU_PUSH_TOKEN`：站点在百度搜索资源平台验证后，把「普通收录 · API提交」推送地址末尾的 token 填进 `BAIDU_PUSH_TOKEN`，开关设成 `true`，worker 每小时把新出现的页面推给百度。第一次只记下已有页面、不推送（它们靠站点地图），之后每个地址只推一次，不超过百度当天给的配额；连续失败一天会出现在每天的跟进清单里。不用就不填，什么都不会发出去。

#### 站长平台的网站验证（2026 年 11 月 8 日）

没有迁移，没有新的环境变量。`site/site.ts` 新增 `SITE.siteVerification`：百度、必应、360、搜狗、神马、头条等站长平台给的 HTML 标签验证码按“meta 名 → 验证码”填进去，就会出现在首页的 head 里；验证通过后也要留着。自己维护 `site/site.ts` 的站，合并时加上这一行，用不到就写 `siteVerification: {}`；不加的话构建会报找不到 `siteVerification`。

#### 页脚的“由 AIHOT 驱动”（2026 年 11 月 8 日）

没有迁移，没有新的环境变量。`site/site.ts` 新增 `SITE.poweredBy`：填了就在侧栏底部和“我的”页底部显示“由 X 驱动”并链到它的网址，模板默认链回 AIHOT。自己维护 `site/site.ts` 的站，合并时把这一行加上；不想显示就写 `poweredBy: null`。不加这一行构建会报找不到 `poweredBy`。

#### 搜索结果里的标题（2026 年 11 月 8 日）

没有迁移，没有新的环境变量。`site/site.ts` 新增必填的 `SEO_TITLES`：热点榜、全部动态、Agent 接入页、关于页、日报周报月报的最新一期和主题页在搜索结果里的标题，读者会搜的词在前，页面自动在最后接上“ · 站名”；首页仍用 `SITE.homeTitle`。自己维护 `site/site.ts` 的站，合并时把模板里的这一段复制过去，再换成你行业的说法；不加的话构建会报找不到 `SEO_TITLES`。

#### 钉钉内容推送（2026 年 11 月 6 日）

新增一个可选的推送渠道：精选卡片可以推到钉钉群（自定义机器人，markdown 消息，支持加签）。没有迁移必做事项，`setup` 启动时自动执行；已有的飞书推送部署升级后行为不变。配置和启用方法见[通知目的地](#通知目的地)，与飞书内容推送互相独立、可同时开。

日报缺期告警按北京时间的具体日期跟踪，跨午夜不会自动恢复；只有对应日报存在才发恢复通知。新缺期检查最近 7 个日历日（含今天），不早于最早的日报或 reports.compose 运行记录；没有历史记录时只检查今天。已告警的日期在这 7 天里一直跟踪，关闭采集/模型或 worker 启动宽限期也不会把缺期当成恢复；超出 7 天仍没有日报的，发一条“没能补出、停止提醒”后不再提醒。旧的 report.daily 状态自动按首次告警时间迁移，保留提醒间隔。出刊后两小时告警、每小时提醒及飞书开关保持不变；无需数据库迁移。自定义 responder 若按旧 `report.daily` 精确匹配，需改为识别 `report.daily:YYYY-MM-DD` 日期键。

#### 读者文字的改用词（2026 年 10 月 9 日）

没有迁移，没有必填的新环境变量。行业包多了 `industry/wording.ts`（读者文字里不用的词，模板里是空的）和提示词 `mend-wording.md`；合并时这两个文件随更新带进来，自己的行业包没有冲突。词表空着就不查、不多调用模型；写了词以后，用了这些词的标题、摘要、推荐理由会多一次模型调用（模型步骤“改用词”，可用选填的 `WORDING_MODEL` 单独选模型）。说明见 [把它改成你的行业](customize.md)。

#### 导航里可以不放某些入口

没有迁移，没有新环境变量。`site/site.ts` 多了 `NAV.hidden`（目前只支持热点榜 `"/hot"` 和主题 `"/topics"`，见 [把它改成你的行业](customize.md)）；框架从 `@aihot/site` 读它，**自己维护 `site/site.ts` 的站，合并时照模板加上 `NAV`**，不加通不过类型检查。模板里是空的，导航和原来一样；隐藏入口不会关闭页面或公开接口。

#### 原帖展示与引擎同步（2026 年 10 月 6 日）

没有新增必填环境变量或数据库迁移。自己维护 `site/site.ts` 的站点需补上 `REPORTS.quiet`，可对照示范配置：日报时段内有资料经过评判、但没有新大事时照常出刊，用这两句做标题与导语；导语的 `{start}`、`{end}` 是时段起止。没有任何资料经过评判仍算采集或判断失败，不伪装成平静的一天。

空正文、纯链接的 X 帖子保留原来的链接、图片和引用，不调用写作或翻译模型；来源允许展示全文时，纯图片帖子也可以显示，现有展示与再分发许可继续生效。已取得实际正文的 X 长文照常处理。旧译文也不会再出现在这些原帖的公开页面里。已生成过错误标题摘要的帖子，可在更新后用 `packages/backend/src/publication/publish.ts` 的 `publishArticle(id)` 重建公开内容，不需要重新调用模型。

MCP 的 `subscriptions/listen` 现在立即返回 HTTP 404 和 JSON-RPC `-32601 Method not found`。服务从不推送变更，普通工具调用照常使用；客户端收到这个回答后不应重试建立常驻订阅。

无需数据库的测试改为 `*.standalone.test.ts`；`npm test` 仍运行全部后端测试，只给需要数据库的文件建副本。可用 `npm run test:standalone` 单独运行这些测试。

#### 社区修复、时间规则与读取优化（2026 年 10 月 4 日）

公开接口版本仍是 4.0.0。没有必填的新环境变量；新增一个选填的 `LLM_REASONING_TOKENS`，见下面 `site/models.ts` 一条。

**开关只认 `true`**：`.env` 里所有 `*_ENABLED` 开关（`COLLECT_ENABLED`、`MODEL_CALLS_ENABLED`、`FEISHU_*_ENABLED`、`INDEXNOW_SUBMIT_ENABLED` 等）只有写成小写的 `true` 才打开。以前写 `1` 或 `TRUE` 也算打开，现在都当作关闭；升级前检查 `.env`，改成 `true`。

**迁移**：新增七个迁移，按上面的步骤等 setup 跑完即可。它们都不删数据，不重写文章或已有向量，也不调用模型；迁移按完整文件名记账，编号相同的不同文件各自执行。

- `0055_publication_selected_published_idx.sql`、`0056_analyses_composite_id_idx.sql`、`0056_publications_pool_category_timeline_idx.sql`、`0057_publications_pool_channel_timeline_idx.sql`：并发建立查询索引，不阻塞正常读写。
- `0056_publication_release_selection_stats.sql`、`0057_analyze_publication_release_selection.sql`：为公开列表创建并收集查询统计。
- `0083_publications_selected_source_idx.sql`：并发建立按信源统计精选的覆盖索引，减少后台统计时的读取。

这次连同这些索引一起减少了公开读取与事件召回的数据库开销，接口内容、搜索权重和事件候选范围不变。

**自己改过这些文件的站，合并时对照新文件**：

- `site/site.ts` 多了几项：
  - `EDITION_TIMES`、`EDITION_WHEN`：日报、周报、月报的出刊时间，原来写死在代码里；排程、日报的时间窗口、缺期告警和提到时间的文案都读它。`public/` 里的文件用占位 `{{dailyTime}}`、`{{weeklyTime}}`、`{{monthlyTime}}`。
  - `ITEM_COPY`：推荐理由叫什么，网页和分享图上显示不显示评分。
  - `REPORTS.descriptions`、`entry`、`metricUnits`、`shareUnit`：报告页面的描述和版面上的说法。
  - `ABOUT`、`CARDS` 里提到出刊时间和推荐理由的文案改成引用上面几项。
  - `DEPLOYMENT.directImageHosts` 改名为 `directFetchHosts`，采集和图片共用这份直连名单。
  - `SITE.feedbackLead`、`SITE.feedbackEmailHint`：反馈页标题下的一句话和邮箱框提示，原来写死在代码里。
  - `SITE.psb`：可选的公安备案号，未办理或不适用时填 `null`。
  - `ABOUT.lead` 里 `{sources}` 两边不再写空格，页面会自动加。
- `site/models.ts`：评分调用参数现在由具名预设的 `scoreCall` 配置；保留 `glm-5.3-flash-selection` 时同步示例中的温度、输出额度和超时。已有自定义模型没写这一项时沿用引擎默认值。
- `site/models.ts` 的 `ModelPreset` 和 `site/site.ts` 的 `Founder` 类型统一从 `@aihot/contracts/site-config` 导入，原有站点配置值保留；自定义过这两个文件时同步类型导入，避免漏掉引擎新增的可选字段。
- 数据库迁移遇到正在导出的 `pg_dump` 会先等待，最长与 worker 排空时间相同；超时后在执行这条迁移前退出，等导出结束后重跑更新命令。其他占锁仍快速报错。
- 迁移会删除已停用的 `translation_attempts.request_tag` 列；翻译正文、尝试记录和付费回执保留。来源发布时间的原始精度另行保存，旧资料无法确定的精度保持未知，不把零点自动当作来源只写了日期。
- `site/models.ts`：推理模型的额度改成明确配置。默认模型设 `LLM_REASONING_TOKENS`，具名模型写 `reasoningTokens`。原来只有名字以 `-think` 结尾的具名模型会多给 4000，这个做法去掉了；自己加过这类模型的，补上 `reasoningTokens: 4000` 才保持原来的额度。推理模型把额度用光时，报错会写明 `finish_reason=length` 和该改哪一项。
- `industry/prompts/story-digest.md`：事件概览换了写法，第一句讲清核心变化和目前的结论，再补必要背景，分成短段，不按日期复述下方的时间线，不评论报道本身，也不再写死行业。已有综述不会被批量重写，随新报道逐步换成新写法；想让某几个事件立即重写，见 [综述评测](story-digest-evaluation.md) 的最后一节（`rewriteStoryDigest`，每个事件一次模型调用）。
- 自己维护的 Compose 文件可以删去 `LOCAL_ROUTER_URL`：分享图预热现在直接复用后端渲染器，不再请求固定的本机端口，没有代码再读这一项，自带的 `docker-compose.yml` 已经去掉。分享图地址、格式和缓存约定不变。

**采集与发布时间**：

- **首次导入之后不再收信源的存档**：以前新信源首次导入后，第二次抓取会把订阅里剩下的旧条目全部当历史内容收进来，逐条付费分析（示范源一次就有上千条）。现在之后的抓取只收发布时间在信源第一次导入前 48 小时以内或之后的条目；没有日期的照收，X 账号不受影响，见 [信源](sources.md#规则旧文不刷屏) 的“旧文不刷屏”。升级前已经收进来的旧条目按原文时间归档，不进“今天”和日报，分析也早已跑完，不用处理。
- **没有可信发布时间的新资料先不公开**：先不进公开列表、精选、报告、热点和推送，从原信源或原文页读到日期后再判断新旧。日期未知时，文章页、结构化数据和 Agent Markdown 标“收录时间”，RSS 不写 `pubDate`；OpenAPI 注明事件时间线和日报快讯的 `publishedAt` 这时是收录时间。
- **JSON 接口里不带时区的时间**（如 `2026-09-30 17:43:58`）按信源的 `publishedAtUtcOffset` 读，默认 `+08:00`。以前按服务器时区读，Docker 里是 UTC，所以已有这类信源的新条目时间会提前 8 小时，变成正确值。
- **文章页日期使用同一来源时区**：详情页补日期与正文提取先用 `detail.publishedAtUtcOffset`，未设则继承信源的 `publishedAtUtcOffset`，再默认 `+08:00`。只作用于之后的采集和补日期，不批量重写已有发布时间。
- **详情补全**：失败或超出本轮次数限制的日期、标题、摘要会在后续采集中补齐，已确认的正文保持原样；信源请求成功却漏掉日期、标题或正文时也会补全，并记进信源健康。Jina 详情规则要与实际返回格式匹配；固定采集起点、Intercom 日期章节及视频描述的配置见 [信源](sources.md)。
- **视频播放页不当正文**：对所有信源生效，YouTube、Vimeo 播放页不再作为文章正文抓取，YouTube 视频页也不再被当成图片。RSS 的视频描述只作摘要，订阅直接提供的真实文字保留。升级不会批量删除或重新分析已有正文；旧视频记录混入播放器导航的，先逐条核实，可在后台“内容诊断”的详情页设为仅摘要，停止展示错误正文。
- **RSS**：确认摘要就是全文的文字订阅可以设 `summaryIsBody`（Atom 的 `summary` 也算）。没有网页的播客单集，原文链接改为音频或视频文件，不再去抓网页。
- **预览和正式采集用同一组过滤**：后台“预览抓取”也套用地址前缀、分类、噪声词、地址改写和 `publishedAfter`，预览里看到的条目就是正式采集会存下的。
- **关掉采集后不再取信源图标**：`COLLECT_ENABLED` 不是 `true` 时，每天 04:40 取信源图标的任务也停下，不再访问信源网站。
- **已核实的历史日期可以纠正**：运维脚本先调用 `admin/content.ts` 的 `previewPublicationDateCorrection`，再按预览给出的版本和校验值调用 `correctPublicationDate`，并记录操作者与理由。只接受新旧日期都早于七天窗口的明确更正；保留材料修订、选稿与归组，不重跑模型。材料或日期已变化，或这次纠正会改变其他公开决定时，会拒绝操作并要求重新核对；没有批量回填，也没有新增公开接口。
- **公开评分可以人工更正或撤销**：后台内容详情支持“按模型”“撤销评分”“人工评分”。人工评分接受 0–100，撤销评分使公开值为 `null`；清除评分覆盖后恢复已保存的模型分数。更正要填写理由并核对版本，保留原始分析和审计记录，同步更新网页、API、RSS、Agent Markdown 与 MCP，不重跑模型。既有文章不会因升级而批量改分或重新入选。

**公开出口**：

- **按类别筛选按 `PUBLIC_CATEGORIES` 走**：API、RSS 和 MCP 的 `category` 取所有在公开接口里算作这一类的类别。不合并分类的站（默认就是），按 `tip` 查不再带出观点；没有 `tip` 类别的行业也能通过类型检查。
- **往期报告仍需重新验证**：日期、周和月份确定的是哪一期，不代表内容永久不变。报告保留出刊时写下的标题和摘要，来源名和引用时间跟随当前公开资料；已撤回的引用及依赖它的导读、封面不再分发。保留报告副本的客户端在 `Cache-Control` 到期后带 `If-None-Match` 重新请求。
- **自行配置过 Nginx 或 CDN 缓存的站点要检查规则**：按 [配域名和 HTTPS](#配域名和-https) 末尾的要求核对，并在更新时清理这些路径已有的代理和 CDN 缓存，包括接入说明 `/api/v1/agent` 和 `/openapi-v1.json`。
- **站点地图重建失败时不再无限沿用旧文件**：进程、磁盘副本和 HTTP 响应共用原来的五分钟期限，过期且无法重建时返回 `503` 和 `Retry-After`。MCP 继续使用 `no-store`；API 和 Agent 内容到期后重新验证。

**工具与修复**：

- **综述评测**：`scripts/eval-story-digests.ts` 从库里导出真实事件，在同一批事件上把现有提示词和候选提示词并排跑，见 [综述评测](story-digest-evaluation.md)。三个评测脚本共用 `scripts/eval-tools.ts`；`eval-selection.ts` 的 `--n`、`--concurrency` 和模型名写错时直接报错。
- **迁移不阻塞读写**：新迁移每个文件只放一条允许在线执行的语句，不整表回填或重写，建索引用 `CREATE INDEX CONCURRENTLY IF NOT EXISTS`；CI 用 `scripts/check-migrations.ts` 检查。统计维护只针对明确的表和列，规则见 [架构](architecture.md#数据库迁移)。
- MCP 请求有大小上限，错误日志去掉凭据。
- 桌面侧栏放大后显示细滚动条。
- 测试按每一步实际的提示词认请求、从 `industry/selection.ts` 读门槛，换行业改写提示词和门槛后不再误报；架构测试不再受路径分隔符影响。

#### 站点文件搬进 `site/`（2026 年 10 月 4 日）

公开接口没有变化，版本仍是 4.0.0。

- **站点自己的文件从 `industry/` 搬到了 `site/`**：`site.ts`、`models.ts`、`brand/`、`pages/`、`public/`、`changelog.json`。`industry/` 只留行业知识：`taxonomy.ts`、`topics.json`、`sources.json`、`prompts/`、`selection.ts`。自己改过这些文件的，合并时把改动挪到 `site/` 下的同名文件。
- **`site.ts` 多了几项**，都可以不填：`SITE.github`、`SITE.llmsIntro`、`SITE.rootIcons`，`POLICY.terms.license`、`POLICY.terms.headers`，`ABOUT.termsAnchor`（二维码卡片可以写 `alias`），以及 `ACCESS`、`ADMIN`、`DEPLOYMENT`、`FEED_COPY`、`PUBLIC_CATEGORIES`，说明见 [把它改成你的行业](customize.md)。`PUBLIC_CATEGORIES` 取代了 4.0.0 时的 `publicAs`：原来在类别上写 `publicAs: "tip"` 的，改在 `PUBLIC_CATEGORIES.merge` 里写（键是这个类别的 key，值是 `"tip"`）。
- **`DEPLOYMENT.requiredSecrets`** 是生产 API 启动时额外检查的凭据清单，默认空；基本会话、图片签名和管理员登录校验仍然生效。只有你的部署要求某个可选集成必须配置时才填写。
- **只属于你这个站的功能可以做成模块**：放进 `modules/<名字>/`，在 `site/modules/` 的清单里启用，见 [架构](architecture.md) 的“模块”。框架本身不带模块。
- **Agent 接入页默认打开 MCP**，页面列出 MCP、RSS 和 API 三种接入方式。Agent Markdown 接口仍在 `/api/v1/agent`，可从页面下方“Agent 使用说明”进入。
- **图片代理可以设流量上限**：`IMGPROXY_UPSTREAM_MB_PER_MINUTE`、`IMGPROXY_UPSTREAM_GB_PER_DAY`（或 `site.ts` 的 `DEPLOYMENT.imageUpstreamBudget`），默认不设。
- **修复**：同样的数据每次给出同样的字节（排序遇到并列时补上唯一的次序，API 和 RSS 的 ETag 不再无故变化）；网页转给 api 的请求不再带上逐跳头，`Connection: close` 不再让下一个 POST 失败；`llms.txt` 的接入方式按实际数，不再写成四种。

#### 升级到公开接口 4.0.0（2026 年 10 月 3 日）

- **模型榜、Codex 重置监控和主题页的大事记不再是框架的一部分**，只留在 AIHOT 上。页面（`/leaderboard`、`/codex-reset`）、接口（`/api/v1/codex-resets`、`/api/v1/codex-resets/recent`、`/api/v1/agent/codex-resets`）和 MCP 工具 `<前缀>_get_codex_resets` 都去掉了，MCP 和 `/openapi-v1.json` 的版本号升到 4.0.0。迁移 `0053` 删掉它们的表（`lb_*`、`monitor_*`、`fx_rates`）和设置，定时任务及其执行队列在 worker 启动时自动撤掉，后台运行记录继续保留；要留这些数据的，升级前先备份。公司主题页的标志改成公司名的首字母。
- **行业包有几处变化**，自己改过 `industry/` 的站，合并时对照新文件补上：
  - `site.ts` 多了 `topicsTitle`、`feedbackExample`、`keywords`、`since`、`interfaceVersion`、`POLICY`（使用规则和隐私说明两页的名字与简介、X 帖子算不算全文）、`ABOUT.description`、`ABOUT.sourcesFallback`、`AGENT`、`REPORTS`、`ALERTS`、`SOURCE_DEFAULTS`、`COMMUNITY_FEEDS`、`CARDS`；作者块的两张二维码卡片加了 `kind`，`ABOUT.copyright` 改成反馈页链接前后的两段。
  - 新增 `models.ts`：具名的模型和每一步默认用哪个，原来写在代码里。
  - 网页左上角的标志从 `apps/web/app/components/Logo.tsx` 搬到 `industry/brand/Logo.tsx`（后来搬到 `site/` 下，见上方）。
  - 新增 `public/`：`robots.txt`、`manifest.webmanifest` 原来在代码里生成，OpenAPI 说明原来在 `reference/`，现在都是这里的文件。原来填了 `contactEmail` 就会生成的 `/.well-known/security.txt`，现在要自己放一份 `public/.well-known/security.txt`（后来搬到 `site/` 下，见上方）。
  - 删掉了 `features.ts`、`chronicle.ts` 和 `chronicles/`；`topics.json` 里的 `orgNames`、`leaderboardProvider`、`chronicleTerms` 不再使用，可以删掉。
  - `taxonomy.ts` 的类别可以写 `feedLabel`（分类 RSS 标题里的名字，示例站用“AI 模型”这样的说法）；`ENTITIES` 加了几家公司。当时类别上还可以写 `publicAs`，让它在公开接口里并进另一类；这个字段后来删掉了，改成 `site/site.ts` 的 `PUBLIC_CATEGORIES.merge`（见上方），再写 `publicAs` 通不过类型检查。
- **推送接口的限流可以设置**：`/api/ingest/items` 每个客户端每分钟最多推几次由 `INGEST_RATE_LIMIT` 决定，`docker compose` 默认 10，和以前一样；不用 Docker 时默认不限，前面没有代理限流的话在 `.env` 里设上。
- **不再使用的环境变量**：`ARTIFICIAL_ANALYSIS_API_KEY`、`MONITOR_MODEL`，可以从 `.env` 删掉。

#### 升级到公开接口 3.0.0（2026 年 10 月 3 日）

- **安全阀默认关**：`COLLECT_ENABLED`、`MODEL_CALLS_ENABLED` 只有写成 `true` 才打开，没写就是关。用 `scripts/init-env.ts` 生成的 `.env` 已经有这两行；自己写的 `.env` 没有的话要补上，否则升级后不再采集、不再调用模型。
- **周报月报接口换了形状**：`/api/v1/weeklies`、`/api/v1/monthlies` 的列表和每一期都带 `periodStart`、`periodEnd`，正文改成 `sections[]`（每栏 `label`、`summary`、`items`），不再有 `title`、`themes`，列表的 `limit` 最多 60。读这两个接口的程序要跟着改；MCP 和 `/openapi-v1.json` 的版本号随之升到 3.0.0。
- **精选的机器出口每条新闻一条**：API 的 `mode=selected`、同步接口和精选 RSS 里，同一条新闻只留代表报道，其他报道以 `remove` 出现在同步的变更里（`mode=all` 里还在）。升级前已经入选的旧报道不会被重新整理，等这条新闻再有报道发布时才归并。
- **精选要等去重确认**：分数够了的资料，要等归组确认它不是精选里已有新闻的重复、带来了新信息，才进精选；确认之前只在“全部动态”。归组用的模型回答不合格式时会停在那里，后台“运行”页能看到。
- **一手只看分级**：`T1` 就是一手，`first_party` 不再单独设置；以前单独标成一手的 `T1_5`、`T2` 信源不再算一手，要算就改成 `T1`。
- **行业包多了几项**：`taxonomy.ts` 新增 `RELEASE`、`PLAIN_TERMS`，评论类的类别标 `commentary: true`，`ENTITIES` 可以写 `otherNames`，`CATEGORY_BY_ITEM_TYPE` 不再使用。已经换成别的行业的站，合并时对照 [把它改成你的行业](customize.md) 补上。
- **主题只读 `industry/topics.json`**：迁移会删掉数据库里的 `topics` 表。只改过数据库、没改文件的主题，升级前先写进文件。公司主题只看 `entityId`，`related` 不再使用。
- **日报不再调用模型**：日报按规则编排，周报月报从日报汇编，模型只写总述和栏目导读；已经出过的各期不重写。
- **提示词有改动**：`industry/prompts/` 里的 `structure.md`、`group-*.md`、`story-digest.md`、`report-period.md` 换成了新的写法，`report-daily-lead.md` 删掉了，新加了 `report-period-sections.md`。改过这些提示词的，对照着把自己的改动搬过去。
- **删掉的脚本**：`scripts/delete-sources.ts`、`scripts/regroup-events.ts`、`scripts/enqueue-analysis.ts`。不要的信源在后台暂停；单篇的重新评估、重新归组在后台“内容诊断”里打开这一篇操作。
- **管理员会话绑定登录方式**（迁移 `0041`）：从还没有会话绑定的版本升级后，未绑定的旧会话需要重新登录。此前已试用会话绑定迁移的数据库可直接升级，已有列和绑定会被保留，无需手动修改迁移记录。之后的规则见下方“管理员会话与配置变更”。
- **3.x 的 `/agent` 默认打开 Agent Markdown**，MCP 的接入说明在 `/agent?tab=mcp`；当前接入页见上方“站点文件搬进 `site/`”。
- **飞书内容群只推 `T1`、`T1_5` 信源的精选。**

### 备份

装了 `modules/access` 的内部站点不往外传备份：每天 04:10 在数据目录的 `backups/` 下做一份本地快照（`aihot-snapshot-<时间>-<随机>/`，内有 `.dump`、文件包 `.tar.gz` 和记录校验值的 `manifest.json`），保留最近 3 份，即使配置了 `DB_BACKUP_STORE_*` 也不上传。本地快照和数据在同一块盘上，请另行把 `backups/` 定期复制到另一台机器。上线前手动做一份并演练恢复：

```bash
$C exec -T worker node scripts/backup.ts
```

恢复演练（恢复到临时库，不碰正在运行的库）：

```bash
SNAP=$($C exec -T worker sh -c 'ls -d /data/backups/aihot-snapshot-* | tail -1')
$C exec -T db createdb -U aihot drill
$C exec -T worker sh -c "cat $SNAP/aihot-*.dump" | $C exec -T db pg_restore -U aihot -d drill --no-owner
$C exec -T db psql -U aihot -d drill -c "SELECT count(*) FROM access_members"   # 和线上的成员数一致
$C exec -T worker sh -c "tar -tzf $SNAP/aihot-files-*.tar.gz" | head            # 文件包可读
$C exec -T db dropdb -U aihot drill
```

复制到另一台机器（备份文件属于容器里的 node 用户，经容器读出，不需要 sudo）：

```bash
$C exec -T worker tar -C /data -cf - backups | ssh 备份机 'cat > powerai-backups-$(date +%F).tar'
```

公开站点在 `.env` 里配置 `DB_BACKUP_STORE_*`（任何 S3 兼容的对象存储），每天 04:10 自动备份到那里。`DB_BACKUP_STORE_SECRET_ID`、`DB_BACKUP_STORE_SECRET_KEY`、`DB_BACKUP_STORE_BUCKET`、`DB_BACKUP_STORE_REGION` 四项都要填；不填 `DB_BACKUP_STORE_DOMAIN` 时按腾讯云 COS 拼地址（`<桶名>.cos.<地域>.myqcloud.com`），用其他 S3 兼容存储时，把这个存储桶的访问域名（含桶名，例如 AWS S3 的 `<桶名>.s3.<地域>.amazonaws.com`）填进 `DB_BACKUP_STORE_DOMAIN`。

一次完整备份包含同一时间戳的数据库 `.dump` 和文件包 `.tar.gz`，文件名取自数据库名：Docker 里数据库叫 `aihot`，所以是 `aihot-<时间>.dump` 和 `aihot-files-<时间>.tar.gz`。文件包保留 `uploads/` 以及仍存本地的 `feedback-screenshots/`，不包含图片缓存或本地备份目录；这些目录里没有文件时只有 `.dump`。已经转发到飞书的图片只保留数据库中的外部引用，文件包不保存飞书上的图片。

每个文件只上传一次，放在一个前缀下：每月 1 日放 `monthly/`，周日放 `weekly/`，其他日子放 `daily/`。可以在对象存储里按前缀设不同的过期时间。

恢复时同时取回这一对文件（只有 `.dump` 的就只恢复数据库）：使用与数据库版本兼容的 `pg_restore` 将 `.dump` 恢复到空数据库，再把文件包解压到数据目录根目录（Docker 中为 `/data`，非 Docker 使用 `AIHOT_DATA_DIR`，默认 `.data`），保留包内的子目录结构，并确保运行进程可读取这些文件。只恢复数据库不能找回仍由 `local:` 引用的反馈截图；旧备份中没有包含的文件也无法凭数据库引用恢复。

下面的手动导出只包含数据库，不包含上述附件目录：

```bash
docker compose exec -T db pg_dump -U aihot aihot | gzip > myhot-$(date +%F).sql.gz
```

数据都在三个 Docker 卷里：`db`（数据库）、`data`（上传的图片、图片缓存、本地备份）、`caddy`（证书）。`docker compose down` 不会删除它们；`docker compose down -v` 会。

### 看日志

```bash
docker compose logs -f --tail 100 api worker
```

后台的“运行”页能看到每个定时任务最近的结果，“信源”页能看到每个信源的抓取状况。

### 管理员会话与配置变更

会话绑定登录时的管理员密码。修改管理员密码或会话密钥后，应重启所有 API 进程，使它们加载相同的新配置；只编辑配置文件不代表正在运行的进程已生效，混用旧代码或旧配置的进程不能提供统一撤权。

有效配置改变后，会话不再接受旧密码的授权；轮换或移除 `SESSION_SECRET` 也会使会话失效。

鉴权时确认失效的会话会被删除，恢复旧配置也不会让它复活。系统不记录全局凭据变更历史：某次配置变化若从未被进程加载，或在恢复前从未被会话检查观察到，不能据此追溯撤销会话。

## 花多少钱

- **模型**：每条新资料先预筛一次；过了预筛的再评两次分、做一次结构化、写一次标题摘要，然后归组（有相近的报道时才调用），另外还有事件综述、周报月报的总述和精选的全文翻译。空正文、纯链接的 X 帖子不调用写作或翻译模型。日报按规则编排，不调用模型。我们用示范信源在本地试跑，第一次导入的 152 条资料一共用了大约 930 次模型调用。之后每天用多少，取决于你的信源每天更新多少条。后台“采编模型与评测”页能看到每一步的调用次数和输入输出 token 数。
- **付费采集**（X、Jina）：按请求计费，默认不启用，填了 key 才会用。
- 所有付费服务都有每分钟、每小时、每天的调用上限（后台“设置 → 付费请求上限”），超过就暂停，不会一夜之间刷爆账单。填 0 表示立即停用这个服务。

想省钱，按这个顺序来：

1. 先看后台“采编模型与评测”页，每一步的调用次数和输入输出 token 都在那里，找出大头再动手。
2. 确认关了思考模式：思考过程按输出 token 计费，`.env.example` 里的 `LLM_EXTRA_JSON` 写了怎么关。
3. 量大的步骤换便宜的模型：`.env` 里可以每一步单独选（`PREFILTER_MODEL`、`SCORE_MODEL`、`STRUCTURE_MODEL`……），也能在“采编模型与评测”页改。换评分模型之前，用 `scripts/eval-selection.ts` 在同一批样本上比一比，别省了钱却选不准。
4. 少放进无关的资料：花费基本跟每天进来的条数成正比。综合新闻站尽量只订和你方向相关的栏目，在“信源”页调低更新频率，暂停量大却很少入选的信源。

## 不用 Docker

需要 Node.js 24.11 以上和 PostgreSQL 16 或 17，系统用 Linux 或 macOS；Windows 上请在 WSL2 里运行，或者用上面的 Docker 方式。

```bash
npm ci
node scripts/init-env.ts --llm-key <你的模型 API Key>
createdb myhot
```

在 `.env` 里加上：

```bash
DATABASE_URL=postgres://你的用户名@127.0.0.1:5432/myhot
```

然后：

```bash
node --env-file=.env scripts/migrate.ts
node --env-file=.env scripts/seed.ts
npm run build -w @aihot/web

NODE_ENV=production API_PORT=3000 node --env-file=.env apps/api/src/main.ts   # 网页与接口，3000 端口
NODE_ENV=production node --env-file=.env apps/worker/src/main.ts              # 后台任务
```

两个进程都要带 `NODE_ENV=production`。api 和 worker 不带它就按开发环境运行：启动时不检查生产密钥，开发模式下若未预先构建网页会仅提供 API。

图片缓存文件默认由 API 返回。自行部署时，只有 API 前方的同机 Nginx 已配置缓存文件的内部转发和代理请求头，才在 API 进程的环境中设置 `MEDIA_ACCEL_REDIRECT=1`。

两个进程要一直运行，生产环境用 systemd 或 pm2 守护（守护配置里同样设 `NODE_ENV=production`）。停止 worker 时给它 515 秒（systemd 的 `TimeoutStopSec=515`、pm2 的 `kill_timeout: 515000` 和 `treekill: false`），覆盖队列的 470 秒排空和数据库清理；systemd 还需设 `KillMode=mixed`，只先通知主进程停止接任务，让正在备份的 `pg_dump`、`tar` 自然完成。被提前杀掉的调用结果不明，要等至少半小时自动放行后才会重试。

开发时用带热更新的方式：`npm run dev:api`、`npm run dev:worker`、`npm run dev:web`。
