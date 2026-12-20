# QQ Native 清洁室台账

> 工作包：W1-12 门禁/夹具/清洁室台账初始化（WS10）· 初始化日期：2026-12-20
> 状态：初始化完成，待 G0 复核；外部研究条目：**0**（W1-12 全程离线，未访问任何第三方 QQ 实现）
> 上游依据（本仓库内）：`docs/plans/qq-native-master-roadmap.md` §5.1 清洁室隔离、§5.3 W1-12、§6 R05/R06；`docs/plans/qq-native-contract-and-acceptance.md` §2.1、§3、§5；`docs/plans/qq-native-protocol-design.md` §6。
> 机读区：文末 `cleanroom-ledger:begin/end` 之间的 JSON 是唯一机读来源，由 `scripts/test-qq-native-cleanroom.mjs` 校验；改台账请同步人读表与 JSON。

## 1. 红线：研究 ≠ 实现

1. **研究 ≠ 实现。** 外部行为研究（SnowLuma / LLBot 等）只能由**单独的研究角色**完成，只产出术语、行为规格与测试预期；研究角色与 WS1–WS6 实现角色不能是同一运行实例的同一上下文。实现方只接收审核后的规格与本项目自制的合成夹具。
2. **不得引入** SnowLuma/LLBot 源码/proto/常量/二进制（包括私有签名、生成物、native 动态库、安装包、拆包产物与抓包原始流量）；不得照译源码或照搬协议定义。不得把「可阅读」当作复制、再分发或操作真实服务的授权。
3. **外部来源必须先登记**：项目、版本/提交、链接、访问日期、许可、获批使用范围、样例生成方式，以及下列字段：来源类别、接触者、时间、文件、审核状态、owner。
4. **研究隔离**：研究取得的原始材料（仓库、源码、proto、抓包、二进制、截图等）不得进入实现目录或提交；只有审核为 `approved` 的规格可被实现方消费。
5. **合成数据**：仓库内夹具一律自制合成，只含假 UIN、假昵称、合成文本与图片占位。禁止真实 QQ 号/群号、真实昵称、真实聊天记录、二维码原图或内容、token、Cookie、设备信息、本机绝对路径/路径凭据、真实抓包或签名材料。
6. **污染处置**：无来源记录、疑似第三方搬运或权限不明的文件 → 立即标 `quarantined`、隔离相关产物、停止提交与发布，交 owner 与用户澄清；未澄清前不得合入。发现泄露 → 轮换/撤销本地凭据、通知用户、补测试缺口（R06）。
7. 本台账**不替代**平台授权判断、许可法律意见、依赖白名单与 SBOM 审核；发布前仍须完成相应审核。

## 2. 字段定义

| JSON 键 | 中文字段 | 约束 |
|---|---|---|
| `id` | 条目 ID | `CL-NNN`，台账内唯一 |
| `sourceType` | 来源类别 | 取值见下方枚举；外部类别只能由独立研究角色登记 |
| `contact` | 接触者 | 接触过原始来源的角色/运行实例（不写个人隐私）；未接触外部来源时必须明示 |
| `date` | 时间 | `YYYY-MM-DD`，首次登记日期 |
| `files` | 文件 | 仓库根相对路径数组（POSIX `/`），路径必须存在；外来原件不得入库 |
| `reviewStatus` | 审核状态 | `draft` / `in-review` / `approved` / `rejected` / `quarantined` |
| `owner` | owner | 负责维护与复核的 WS/子任务 owner |
| `reviewer` | 审核人 | 待审为 `null`；`approved` 必须有明确审核人 |
| `source` | 来源说明 | 自研写明「本项目自产」；外部来源必须写项目、版本/提交、链接、许可、获批范围 |
| `permittedUse` | 获批用途 | 明确可用在哪里；未知或未审即不可消费 |
| `sampleGeneration` | 样例生成方式 | 手写合成/脚本生成/不适用；外部研究只说明期望如何生成，不收录第三方原样样例 |

**来源类别（`sourceType`）枚举**

- `first-party-plan`：本项目既有规划/契约文档。
- `first-party-code`：本项目自写代码、脚本或说明文档。
- `synthetic-fixture`：本项目自制合成夹具（手写或脚本生成，非抓包、非录制、非外部派生）。
- `external-behavior-research`：外部项目的行为/术语研究（仅限独立研究角色登记）。
- `external-public-spec`：可合法使用的公开规范。
- `approved-blackbox-observation`：获批的黑盒输入/输出观察（仅限独立研究角色登记）。

## 3. 审核状态机

`draft → in-review → approved | rejected`；任意状态发现污染疑点 → `quarantined`（停止使用并隔离）；`quarantined → in-review` 仅在 owner 记录澄清依据后允许。

- `draft`：仅有草稿，不得被测试或实现引用。
- `in-review`：已登记，待 owner / G0 复核；**W1-12 初始化条目均为 in-review**，不冒充已获批。
- `approved`：审核通过，可作为规格或仓库夹具使用；外部来源还须 `reviewer` 非空且 `permittedUse` 明示获批范围。
- `rejected`：明确拒绝，不得进入实现或发布物。
- `quarantined`：污染疑点，已隔离；未澄清前不提交、不发布（R05 触发即行动）。

## 4. 台账条目

| ID | 来源类别（sourceType） | 接触者（contact） | 时间（date） | 文件（files） | 审核状态（reviewStatus） | owner |
|---|---|---|---|---|---|---|
| CL-001 | `first-party-plan` | WS10（w1-cleanroom）只读本仓库规划文档；未接触外部来源 | 2026-12-20 | `docs/plans/qq-native-master-roadmap.md`<br>`docs/plans/qq-native-contract-and-acceptance.md`<br>`docs/plans/qq-native-protocol-design.md` | `in-review` | WS10 |
| CL-002 | `first-party-code` | WS10（w1-cleanroom）；未接触外部来源 | 2026-12-20 | `docs/plans/qq-native-cleanroom-ledger.md`<br>`scripts/fixtures/qq-native/README.md`<br>`scripts/test-qq-native-cleanroom.mjs`<br>`scripts/test-qq-native-journey.mjs` | `in-review` | WS10 |
| CL-003 | `synthetic-fixture` | WS10（w1-cleanroom）；未接触外部来源 | 2026-12-20 | `scripts/fixtures/qq-native/cleanroom/j01-first-boot.json`<br>`scripts/fixtures/qq-native/cleanroom/j02-qr-login.json`<br>`scripts/fixtures/qq-native/cleanroom/j03-private-chat.json` | `in-review` | WS10 |
| CL-004 | `synthetic-fixture` | W1-06 owner（WS3）创建；WS10 只读登记，未修改 | 2026-12-20 | `scripts/fixtures/qq-native/codec/vectors.json` | `in-review` | WS3（W1-06） |

> CL-004 是仓库内既有 W1-06 产物：文件自述为合成 protobuf wire 向量、不含 QQ 字段号，由 W1-06 owner 在 G0 确认来源与生成方式；W1-12 未改动其内容。

## 5. 外部研究登记（当前为空）

截至 2026-12-20，本台账**没有**外部行为研究、公开规范引用或黑盒观察条目。W1-12 全程离线，未访问 SnowLuma、LLBot 或任何第三方仓库、制品、文档；未取得任何第三方源码、proto、常量表或二进制。

后续若确需外部行为研究，只能由**独立研究角色**新增 `external-*` / `approved-blackbox-observation` 条目并登记项目、版本/提交、链接、访问日期、许可、获批范围与样例生成方式，经 owner 与用户审核后才能成为可消费规格。该条目不得把对方源码、proto、常量、生成物或二进制写进本仓库。

## 6. 后续登记（先登记后合入）

- W1-07（凭据假数据）、W1-08（`scripts/fixtures/qq-native/login/**` 若创建）、W1-09（策略故障注入）、W1-10（server 测试）及其他 W2+ 夹具：由各自 owner 在首次合入前向本台账机读区追加条目；W1-12 不代写、不预判其来源，也不修改 `codec/` 与 `login/`。
- 修改已登记文件、更换生成方式或引入外部来源时，`reviewStatus` 回退为 `in-review` 并重跑 `node scripts/test-qq-native-cleanroom.mjs` 与 `node scripts/test-qq-native-journey.mjs`。
- 发现污染：把相关条目与文件标 `quarantined`，隔离产物，未澄清前不提交、不发布。

## 7. 机读台账（cleanroom-ledger JSON）

<!-- cleanroom-ledger:begin -->
```json
{
  "schemaVersion": 1,
  "ledgerId": "qq-native-cleanroom",
  "initializedAt": "2026-12-20",
  "owner": "WS10",
  "policy": {
    "researchIsNotImplementation": true,
    "thirdPartyQqArtifactsAllowed": false,
    "externalResearchEntries": 0,
    "contaminationAction": "quarantine-and-stop"
  },
  "entries": [
    {
      "id": "CL-001",
      "sourceType": "first-party-plan",
      "contact": "WS10（w1-cleanroom）只读本仓库规划文档；未接触外部来源",
      "date": "2026-12-20",
      "files": [
        "docs/plans/qq-native-master-roadmap.md",
        "docs/plans/qq-native-contract-and-acceptance.md",
        "docs/plans/qq-native-protocol-design.md"
      ],
      "reviewStatus": "in-review",
      "owner": "WS10",
      "reviewer": null,
      "source": "本项目既有规划/契约文档（first-party，in-repo）；W1-12 的清洁室、脱敏与旅程验收约束出处",
      "permittedUse": "提取 W1-12 门禁/清洁室/隐私约束与验收 ID；不把文档中引用的公开项目当作实现素材",
      "sampleGeneration": "不适用（未生成样例）"
    },
    {
      "id": "CL-002",
      "sourceType": "first-party-code",
      "contact": "WS10（w1-cleanroom）；未接触外部来源",
      "date": "2026-12-20",
      "files": [
        "docs/plans/qq-native-cleanroom-ledger.md",
        "scripts/fixtures/qq-native/README.md",
        "scripts/test-qq-native-cleanroom.mjs",
        "scripts/test-qq-native-journey.mjs"
      ],
      "reviewStatus": "in-review",
      "owner": "WS10",
      "reviewer": null,
      "source": "本项目自研（W1-12）：清洁室台账、夹具说明、门禁校验脚本与旅程测试骨架",
      "permittedUse": "仓库内清洁室审计与离线门禁；旅程脚本仅为骨架，不宣称 E2E 已实现",
      "sampleGeneration": "不适用（规则校验脚本）；脱敏测试样例只在测试进程内存中合成，不落盘"
    },
    {
      "id": "CL-003",
      "sourceType": "synthetic-fixture",
      "contact": "WS10（w1-cleanroom）；未接触外部来源",
      "date": "2026-12-20",
      "files": [
        "scripts/fixtures/qq-native/cleanroom/j01-first-boot.json",
        "scripts/fixtures/qq-native/cleanroom/j02-qr-login.json",
        "scripts/fixtures/qq-native/cleanroom/j03-private-chat.json"
      ],
      "reviewStatus": "in-review",
      "owner": "WS10",
      "reviewer": null,
      "source": "本项目手写合成（离线；非抓包、非录制、非外部项目派生）",
      "permittedUse": "J01–J03 旅程夹具与脱敏门禁的初始数据；供后续 W1-05..W1-10 接线时引用，mock 通过不等于实机验收",
      "sampleGeneration": "按验收契约手写 JSON：9000 开头的合成号段假 UIN、合成昵称、合成文本、头像/图片/二维码占位对象；无二进制、无凭据、无真实数据"
    },
    {
      "id": "CL-004",
      "sourceType": "synthetic-fixture",
      "contact": "W1-06 owner（WS3）创建；WS10 只读登记，未修改",
      "date": "2026-12-20",
      "files": [
        "scripts/fixtures/qq-native/codec/vectors.json"
      ],
      "reviewStatus": "in-review",
      "owner": "WS3（W1-06）",
      "reviewer": null,
      "source": "仓库内既有 W1-06 产物；文件自述为合成 protobuf wire 向量、不含 QQ 字段号；未声明外部来源，待 W1-06 owner 在 G0 确认",
      "permittedUse": "W1-06 codec 黄金向量测试（离线）",
      "sampleGeneration": "按 W1-06 文件说明为合成 wire 向量；具体生成方式待 W1-06 owner 确认"
    }
  ]
}
```
<!-- cleanroom-ledger:end -->
