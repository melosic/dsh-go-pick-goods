// 选品参谋 · 本地 dsh-go 插件
// App 端只画 package.json 里 dshGo 声明的入口和这里返回的 JSON 视图；
// 「怎么挑」的方法论在 skill/pick-goods/SKILL.md，由 apply() 在插件加载时注册进
// skills 服务——插件一停用就不执行，技能跟着消失，不会出现「关了插件还在用技能」。
import { readFileSync } from 'node:fs'

export const name = 'dsh-go-pick-goods'

const SKILL_FILE = new URL('../skill/pick-goods/SKILL.md', import.meta.url)

// skills.register 要的是不带 frontmatter 的正文，所以这里把两段分开读。
function readSkill() {
  const raw = readFileSync(SKILL_FILE, 'utf8')
  const match = /^---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*\r?\n([\s\S]*)$/.exec(raw)
  if (match === null) throw new Error('SKILL.md 缺 frontmatter')
  const meta = {}
  for (const line of match[1].split(/\r?\n/)) {
    const at = line.indexOf(':')
    if (at > 0) meta[line.slice(0, at).trim()] = line.slice(at + 1).trim()
  }
  if (!meta.name || !meta.description) throw new Error('SKILL.md frontmatter 缺 name / description')
  return {
    name: meta.name,
    description: meta.description,
    ...(meta.whenToUse === undefined ? {} : { whenToUse: meta.whenToUse }),
    content: match[2].trim(),
    source: 'plugin:dsh-go-pick-goods',
  }
}

const BRIEF_HEAD = '帮我挑一个商品，先调用 skill 工具加载 pick-goods 技能，再严格按里面的方法论来：\n0. 先跟我确认在哪个平台买（本机装了哪些购物 App 先查一下），别自己默认\n1. 先说清你理解的需求和验收标准\n2. 至少 3 个候选，覆盖不同价位——结果页只看第一屏，凑不齐才滑一次，别往下滑找更便宜的；**选完先用一句话把候选池报给我，等我说行再往下查**\n3. 信息补全四层：参数卡→客服→详情长图→评价；缺口一列出来就先点开客服，先发商品卡片说明是哪个链接、再发问题，然后边等回复边翻长图\n4. 给我真实到手价和单位价\n5. 最后用 dsh-ui 把结论画出来，固定画两张、别只画一张：先定这个品类的「可比单位」（食品按每 100g/100ml，生鲜按每斤含损耗，电器按功率容量年电费，服装按单件价+面料+安全类别，化妆品按每 ml/g，家居按每平米/每张板，母婴按每片每次……按品类选轴，别照搬）；第一张用 chart kind=hbar 比可比单位的价格，第二张用 compare 逐项对参数（差距就是一个数时用 metric 2-4 个摆「多花的钱买到什么」），两张不许画同一组数字。每个图必须带单位和口径（如「按券后到手价÷总毫升数，X月X日实时价」），数据必须真实，估算写进 caption。没内容的图别硬凑，但主结论至少两张\n6. 文字部分只留：推荐 / 理由带出处 / 风险 / 没查到什么\n我要买的是：'

const CHECK_HEAD = '先调用 skill 工具加载 pick-goods 技能，再用它帮我验一下这个商品靠不靠谱：\n0. 先确认这是哪个平台的东西，平台不同查法不同\n1. 先列这个品类的关键核验项（有法定含义的词、有强制标准的指标）\n2. 逐项查：参数卡→客服→详情长图→评价；先点开客服发商品卡片+问题，再回来翻长图，两件事一起做，查不到的告诉我你去问了什么\n3. 指出页面上的营销话术，换成可验证的数值和编号\n4. 最后用 dsh-ui 把核验结果画出来：按这个品类选轴（食品比配料和每 100g 数值，电器比功率和能效，服装比面料成分和安全类别，化妆品比全成分和每 ml 价，家居比甲醛等级和每平米价……），核验项逐项对比用 table 或 compare，硬伤用 callout tone=warn，图必须带单位和口径\n5. 文字部分只留：值不值 / 硬伤 / 还需要确认什么\n商品链接或名字：'

const BRAND_HEAD = '先调用 skill 工具加载 pick-goods 技能，再用它帮我横向比一下同类商品的几个品牌：\n0. 先确认在哪个平台买，搜之前先定好统一的规格\n1. 用「品类 + 关键规格」搜出候选，只看第一屏，记下价格区间和品牌 / 店铺名；列表价只是线索，不能直接当对比价\n2. 每个品牌开一件同规格的，核对四项：规格与材质成分、销量与好评、售后政策、可查证证据；先发客服问题再翻详情长图并回访；客服首答及后续回复要跟 SKU / 详情页 / 包装图交叉核对（容量、材质、型号、滤网或杯盖说法矛盾就追问一次，仍不一致记「未确认 / 风险」）；「稍等」后发来的链接、PDF、视频或商品卡不算答复，要实际打开核实，缺项再追问一次，仍缺记「未确认」；机器人或 AI 客服答复标明仅供参考；耐用商品单列耗材 / 配件单价、标配数量与更换周期，拿不到记「未确认」，不能只比主机价\n3. 不同店铺、不同搜索入口默认选中的 SKU 可能不同，页面标价会跟着变；必须打开规格 / 款式面板，选中同一容量、同一材质档后再记价格，列表价或默认 SKU 价不能直接横向比；价格按到手价算，写清补贴 / 红包 / 淘金币以及政府补贴 / 以旧换新 / 白条立减 / 满减等前提，不能把补贴价和普通价混比；京东先看「商品」tab 的参数 / 规格包装，详情里的「店内优选」广告可跳过；遇到安全验证交给我处理\n4. 最后用 dsh-ui 画两张图：第一张 hbar 比到手价或单位价，第二张 compare 逐项对比规格 / 售后 / 证据 / 耗材，图带单位和口径（写明同规格档位与日期）\n5. 文字只留：2-3 个方案与各自适用条件、哪家证据不足、哪条退换条款影响决策；关键证据（执行标准 / 认证 / 耗材成本）没补齐时结论降级为「有条件的性价比推荐，先确认 X」，不给无条件首选\n我要比的品类和规格：'

const VARIANT_HEAD = '先调用 skill 工具加载 pick-goods 技能，再用它帮我按规格分档对比候选商品：\n0. 先确认在哪个平台买，以及按哪个规格维度分档（厚度 / 硬度 / 含量 / 材质等级……），全程只按这一个维度\n1. 搜出同类候选，只看第一屏；逐个开详情页，列表价对应默认规格，以详情页选中的规格为准\n2. 每件记录：价格、该档具体数值、销量与评价数、检测或认证说明、客服对关键参数的答复、退换限制\n3. 一档一组，档内按证据完整度排序；每档给一个推荐和理由，留一两个备选；只有一家能做的档位单独标出，缺档就写缺档\n4. 价格跨度大时补一条按单位规格折算的价格对比\n5. 最后用 dsh-ui 画两张图：第一张 hbar 比各档单位价，第二张 compare 逐档对比规格与证据，图带单位和口径\n6. 文字只留：每档推荐 / 理由带出处 / 缺档与证据不足 / 没查到什么\n品类和分档维度：'

const VERIFY_HEAD = '先调用 skill 工具加载 pick-goods 技能，再用它帮我核对这个已有商品（名称 / 型号 / 链接），先确认规格是否可靠，不下单：\n0. 先确认在哪个平台\n1. 搜到后先看标题、店铺、规格是否对得上；页面明确无结果就如实记录，不要反复换词硬搜\n2. 详情页核对商品名、所选规格、当前价格、店铺、发货信息，并读材质、结构、厚度 / 尺寸；有多个规格逐个切换记录差异\n3. 客服逐项问关键点（材质组成、夹层或胶水、标称密度 / 厚度、质保与检测依据），确认消息发进对话再等回复；客服说法和买家评价都不能当官方参数，分开记已确认 / 未确认\n4. 需要保留候选时点收藏，确认显示已收藏；收藏不是下单\n5. 最后用 dsh-ui 画出核验结果：逐项 table 或 compare，硬伤用 callout tone=warn，图带单位和口径\n6. 文字只留：值不值 / 硬伤 / 还需要确认什么\n商品名称、型号或链接：'

const FAVORITE_HEAD = '先调用 skill 工具加载 pick-goods 技能，再用它帮我把推荐的这几件商品加进收藏夹，只收藏，不下单、不支付（各购物 App 通用）：\n0. 先确认平台；打开对应购物 App 后先用 screen 看当前页，遇到活动页、弹窗或上次停留页先返回，直到能看到首页或搜索入口；别连按返回把 App 退掉。各平台按钮位置、提示语和收藏夹名称不同，一律以 screen 实际读到的文字为准，别照搬拼多多的提示或编号\n1. 只从首页搜索框搜商品全名，不看广告位和推荐流；结果列表里逐条核对商品标题、店铺名，只点与推荐一致的那一条\n2. 进详情页先核对标题、店铺和已选规格 / 型号；同一商品常有多家店、多个规格共用一个详情页，确认是同一家店、同一款、同一规格再收藏；价格或规格与推荐时明显不同就停下告诉我，不要改选别的商品\n3. 收藏按钮是开关：只点一次收藏，别点旁边的加入购物车 / 购物车、领券、立即购买、支付；已经显示「已收藏」就不要再点，第二次会取消\n4. 点完立刻用 screen 看两处：是否弹出收藏成功类提示，按钮是否从「收藏」变为「已收藏」\n5. 全部点完进个人中心 / 我的 → 收藏类入口（常见叫法：我的收藏、商品收藏、收藏夹、收藏的宝贝；拼多多实测在「个人中心 → 商品收藏 / 我的收藏」），逐条核对里面确实有这几件、店铺和规格一致，收藏数比操作前增加了几件；只在详情页看到按钮变色不算办成\n6. 遇到登录、实名、验证码、授权、已下架、店铺或规格对不上、点收藏后无提示 / 按钮没变 / 收藏夹里找不到，或误入订单、付款页，立刻停下，把当前屏幕和已核对的信息告诉我，由我处理\n7. 最后汇报哪几件已收藏、分别在哪家店、收藏夹核对结果；全程不提交订单、不支付\n要收藏的商品：'

const BY_CATEGORY = {
  food: '这次买的是吃的/喝的。请重点查：配料表（按含量降序）、产品种类（纯的/调制/饮料）、执行标准号、生产日期与保质期、营养成分表单位（每 100g 还是每份）、SC 生产许可证、净含量换算单位价。参数卡没有配料表就先点开客服，发商品卡片 + 要包装背面实拍图，边等回复边翻详情长图的产品信息块。',
  appliance: '这次买的是电器/数码。请重点查：3C 认证编号、额定功率（不是峰值）、容量尺寸、能效等级、保修期是否全国联保、电商专供型号有没有减配（和官方型号逐项对）。',
  apparel: '这次买的是衣服/鞋/纺织。请重点查：面料成分比例、安全类别 A/B/C（贴身穿必须 B 类以上）、执行标准和吊牌、实测尺码数据不是 S/M/L。',
  beauty: '这次买的是化妆品/日化。请重点查：全成分表（按含量降序）、备案号或注册证号、保质期和开封后使用期、功效宣称是不是需要特殊化妆品特证。',
  home: '这次买的是家居/建材/家具。请重点查：板材甲醛释放限量等级、实木 vs 多层 vs 颗粒板的真实材质、尺寸能不能进门进电梯、运费上楼费和安装费。',
  baby: '这次买的是母婴/宠物/保健。请重点查：适用年龄或段位、婴配粉配方注册号、宠物食品成分禁忌、保健食品有没有蓝帽子标志和批准文号。',
}

const SCRIPTS = {
  s1: '麻烦发一下包装背面的产品信息图（配料表 + 执行标准 + 生产许可证那面），谢谢',
  s2: '商品详情里没找到 XXX，能发一下包装实拍图吗？我下单前想确认一下',
  s3: '详情页我翻完了，没看到配料表，麻烦发图',
  s4: '这台机器的铭牌参数图和 3C 认证编号能发一下吗？',
}

// 点平台 → 塞一段「就在这个平台买 + 这个平台要特别当心什么」进输入框
const PLATFORM = {
  pdd: { name: '拼多多', text: '这次就在拼多多买。拼多多的参数卡永远是固定六项、没有配料表和材质成分，所以：进客服先点右下角的「点击发送该商品」把这款发过去，再发客服问题要包装背面实拍图，然后边等回复边翻详情长图（产品信息块常在倒数 1-3 张），三条并行。看「已拼」要和评价数、店铺评分对得上。' },
  taobao: { name: '淘宝/天猫', text: '这次就在淘宝/天猫买。天猫店先看营业执照和品牌授权，淘宝店看开店年限和动态评分；同款多店时按到手价排，别按标价。价格、规格、赠品逐店对齐再比。' },
  jd: { name: '京东', text: '这次就在京东买。先分清「京东自营」和第三方：自营售后强但价格高，第三方看店铺资质。大件要确认送货上门、上楼费、安装费算进到手价。' },
  ali1688: { name: '1688', text: '这次就在 1688 买。先确认起订量、是否支持一件代发、是否含税含运费，再看是不是源头工厂（看厂龄、看主营占比）。批发价要按实际拿货量算单位价。' },
  xianyu: { name: '闲鱼', text: '这次就在闲鱼买。看卖家芝麻信用和实拍图数量，问清成色、保修、有无拆修；一律走平台交易，绝不私下转账，收货前录开箱视频。' },
  douyin: { name: '抖音', text: '这次就在抖音买。直播价要确认是不是限时、能不能开发票、支不支持 7 天无理由；主播口播的参数要回到商品详情页核对一遍。' },
}

const PLATFORM_ORDER = ['pdd', 'taobao', 'jd', 'ali1688', 'xianyu', 'douyin']

function book() {
  return {
    type: 'stack',
    title: '选品手册',
    children: [
      { type: 'callout', tone: 'warn', text: '铁律：结果页只看第一屏，最多滑一次——越往下越便宜但质量和销量断崖下跌，而且每滑一屏都是用户的时间。先确认在哪个平台买，再查信息；信息没查全不许下结论。参数卡永远没有配料表/材质成分，缺口一列出来就先点开客服：先发商品卡片，再发问题，然后边等回复边翻详情长图。整个流程 3-5 分钟出结论。' },
      { type: 'text', text: '第 0 步：在哪个平台买（点一下塞进输入框）', style: { size: 'title', weight: 'bold' } },
      { type: 'actions', items: [
        { label: '拼多多', action: 'plat:pdd' },
        { label: '淘宝天猫', action: 'plat:taobao' },
        { label: '京东', action: 'plat:jd' },
      ] },
      { type: 'actions', items: [
        { label: '1688', action: 'plat:ali1688' },
        { label: '闲鱼', action: 'plat:xianyu' },
        { label: '抖音', action: 'plat:douyin' },
      ] },
      { type: 'text', text: '四层信息漏斗', style: { size: 'title', weight: 'bold' } },
      { type: 'steps', items: [
        { label: '商品页参数卡', status: 'current', detail: '只用来筛掉明显不合适的，不用于下结论' },
        { label: '问客服（先发问）', status: 'current', detail: '先发商品卡片再提问，别问「有没有」，直接要图' },
        { label: '翻详情长图', status: 'todo', detail: '客服在等回复时正好翻，重点倒数 1-3 张' },
        { label: '评价 / 问大家 / 追评', status: 'todo', detail: '问大家比评价有用，中评区真话最多' },
      ] },
      { type: 'text', text: '按品类补全（点一下塞进输入框）', style: { size: 'title', weight: 'bold' } },
      { type: 'actions', items: [
        { label: '食品', action: 'cat:food' },
        { label: '电器', action: 'cat:appliance' },
        { label: '服装', action: 'cat:apparel' },
        { label: '化妆', action: 'cat:beauty' },
      ] },
      { type: 'actions', items: [
        { label: '家居', action: 'cat:home' },
        { label: '母婴', action: 'cat:baby' },
      ] },
      { type: 'text', text: '客服话术（点一下放进输入框）', style: { size: 'title', weight: 'bold' } },
      { type: 'list', items: [
        { title: '先发商品卡片', subtitle: '进客服先点右下角卡片把这款发过去，客服才知道你问哪个链接', trailing: '别跳过', tone: 'warn' },
        { title: '要包装图', subtitle: '别问「有配料表吗」，客服会顺手回「没有」', action: 'say:s1' },
        { title: '兜底问法', subtitle: '把 XXX 换成你要找的那项', action: 'say:s2' },
        { title: '客服打太极', subtitle: '「详情页都有的哦」的时候用', action: 'say:s3' },
        { title: '要铭牌和认证', subtitle: '电器类', action: 'say:s4' },
      ] },
      { type: 'text', text: '营销话术警惕', style: { size: 'title', weight: 'bold' } },
      { type: 'table', columns: ['话术', '真相'], rows: [
        ['食品级 / 医用级', '多数无标准定义，看执行标准和检测报告'],
        ['0 添加 / 纯天然', '不等于没糖没盐，无强制标准'],
        ['原价 999 现价 99', '划线价常是虚的，看历史价和其他平台'],
        ['已售 10 万+', '可能是累计单量含刷单，配合评价数看'],
        ['A2 / 有机 / 进口', '看是国标、团标还是自说，要认证编号'],
      ] },
      { type: 'callout', tone: 'info', text: '换算到手价：标价 − 券 − 满减 + 运费 + 安装费，再除以实际可用数量。单位价才是可比的。' },
      { type: 'text', text: '给结论：先定可比单位，再画图', style: { size: 'title', weight: 'bold' } },
      { type: 'table', columns: ['品类', '比什么', '怎么画'], rows: [
        ['食品 / 饮品', '每 100g / 100ml', 'chart 横条'],
        ['生鲜', '每斤（算损耗）', 'chart 横条'],
        ['电器 / 3C', '功率·容量·年电费', 'compare'],
        ['服装 / 纺织', '单件价·面料·安全类别', 'compare'],
        ['化妆 / 日化', '每 ml / 每 g', 'chart 或 compare'],
        ['家居 / 建材', '每平米·每张板·每延米', 'compare'],
        ['母婴', '每片 / 每次', 'chart 横条'],
        ['通用兜底', '到手价·单位价·关键指标', 'metric 三连'],
      ] },
      { type: 'callout', tone: 'info', text: '固定画两张：第一张 hbar 比价格（每升 / 每 100g / 每片 / 每平米），第二张 compare 比参数或 metric 比差值，两张不许画同一组数字。图必须带单位和口径（「按券后到手价÷总毫升数，X 月 X 日实时价」），估算值写进 caption；一条回复最多两个视图，第三层风险用 callout 文字顶。' },
      { type: 'text', text: '按场景挑流程（点一下塞进输入框）', style: { size: 'title', weight: 'bold' } },
      { type: 'actions', items: [
        { label: '横向比品牌', action: 'brand' },
        { label: '按规格分档', action: 'variant' },
        { label: '核对已有商品', action: 'verify' },
        { label: '存进收藏夹', action: 'favorite' },
      ] },
      { type: 'actions', items: [
        { label: '开始选品', action: 'brief', style: 'primary' },
        { label: '验一下已有商品', action: 'vet' },
      ] },
    ],
  }
}

// 输入框上方「插件」弹层里的入口卡：只放入口，不摆正文
function entry() {
  return {
    type: 'stack',
    title: '选品参谋',
    children: [
      { type: 'callout', tone: 'warn', text: '先确认平台，再查信息；缺口一列出来就先问客服，边等回复边翻长图。' },
      { type: 'actions', items: [
        { label: '选品手册', action: 'open-book', style: 'primary' },
        { label: '标准号速查', action: 'open-std' },
      ] },
      { type: 'actions', items: [
        { label: '开始选品', action: 'brief' },
        { label: '验已有商品', action: 'vet' },
      ] },
      { type: 'actions', items: [
        { label: '横向比品牌', action: 'brand' },
        { label: '按规格分档', action: 'variant' },
        { label: '核对已有商品', action: 'verify' },
        { label: '存进收藏夹', action: 'favorite' },
      ] },
    ],
  }
}

const SNAPSHOT_DATE = '2026-12-23'

function todayISO(date = new Date()) {
  const pad = (n) => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

function daysBetween(from, to) {
  const a = new Date(from + 'T00:00:00Z')
  const b = new Date(to + 'T00:00:00Z')
  return Math.round((b - a) / 86400000)
}

// 状态由日期算出来：过期/待生效不靠写死的「现行」字符串
function gbFood(today) {
  const reached = (date) => today >= date
  const since = (date) => (reached(date) ? `已于 ${date} 实施` : `将于 ${date} 实施`)
  const upcoming = (date) => `待实施（${date} 施行，还有 ${daysBetween(today, date)} 天）`
  return [
    ['灭菌乳（常温纯牛奶）', 'GB 25190-2010 + 第1、2号修改单', '现行', '第1号修改单 2025-09-16 生效：只用生乳、禁复原乳；加乳粉的归调制乳'],
    ['巴氏杀菌乳', 'GB 19645-2010', '现行', '仅以生乳为原料，蛋白质 ≥2.9g/100g'],
    ['A2 β-酪蛋白奶', '无强制国标；团标 T/CNHFA 422-2023', '现行（团标）', '团标只约束蛋白质 ≥3.2g/100g；「A2β≥0.9g」是认证机构口径，不是团标条款'],
    ['婴幼儿配方乳粉', 'GB 10765 / 10766 / 10767-2021', '现行', '2023-02-22 实施；注册号「国食注字YP+4位年代号+4位顺序号」'],
    ['大米', 'GB/T 1354-2018', '现行（推荐性）', '2019-05-01 实施，替代 2009 版'],
    ['植物油', 'GB 2716-2018', '现行', '调和油须命名「食用植物调和油」并标各油比例'],
    reached('2026-12-01')
      ? ['酿造酱油', 'GB/T 18186-2025《酱油质量通则》', '现行（推荐性）', '2026-12-01 已实施，替代 GB/T 18186-2000']
      : ['酿造酱油', 'GB/T 18186-2000', '现行（推荐性）', '新版 GB/T 18186-2025《酱油质量通则》2026-12-01 才实施'],
    reached('2027-09-01')
      ? ['酿造食醋', 'GB/T 18187-2026《食醋质量通则》', '现行（推荐性）', '2027-09-01 已实施，替代 GB/T 18187-2000']
      : ['酿造食醋', 'GB/T 18187-2000', '现行（推荐性）', '新版 GB/T 18187-2026 已发布，2027-09-01 才实施'],
    ['蜂蜜', 'GB 14963-2011', '现行', `强制国标；推荐性 GB/T 47735-2026 ${since('2026-12-01')}`],
    ['包装饮用水', 'GB 19298-2014', '现行', '不含天然矿泉水；矿泉水看 GB 8537-2018'],
    reached('2027-03-16')
      ? ['预包装食品标签', 'GB 7718-2025', '现行', '2027-03-16 已实施，替代 2011 版；禁「零添加/不添加」']
      : ['预包装食品标签', 'GB 7718-2011', '现行', '2025 版 2027-03-16 才实施；新版禁「零添加/不添加」'],
    reached('2027-03-16')
      ? ['营养成分表', 'GB 28050-2025', '现行', '2027-03-16 已实施；强制「1+6」+NRV%']
      : ['营养成分表', 'GB 28050-2011', '现行', '现强制「1+4」+NRV%；2025 版改「1+6」，加饱和脂肪和糖'],
    ['食品添加剂', 'GB 2760-2024', '现行', '2025-02-08 已实施，配料表核验以此为准'],
    ['食品生产卫生', 'GB 14881-2025', reached('2026-09-02') ? '现行' : '待实施（2026-09-02 施行）', `2026-09-02 ${reached('2026-09-02') ? '已' : '才'}实施，12 年来首次全面更新`],
    ['食品标识监管', '市场监管总局令第 100 号', reached('2027-03-16') ? '现行（2027-03-16 施行）' : upcoming('2027-03-16'), '「零添加」实施后不得继续销售；网售须在销售主页面刊载标签信息'],
    ['委托生产 / 代工 / 白牌', '市场监管总局令第 113 号', reached('2026-12-01') ? '现行（2026-12-01 施行）' : upcoming('2026-12-01'), '须同时标委托方与受托方信息，白牌必查'],
  ]
}

const GB_OTHER = [
  ['家电安全', 'GB 44246-2024', '现行', '2026-08-01 已实施，替代 GB 4706.1-2005；CCC 换版截止 2027-08-01'],
  ['CCC 强制认证', 'CCC 目录 2023 修订，16 大类 96 种', '现行', '电扇 0702 / 空调 0703 / 电饭锅 0718；2025 年目录另有增删'],
  ['充电宝', '2023-08-01 纳入 CCC', '现行', '2024-08-01 起无证禁售'],
  ['能效标识', '《能源效率标识管理办法》2016 年第 35 号令', '现行', '2026 年版目录 37 类；energylabel.com.cn 可查'],
  ['纺织品安全', 'GB 18401-2010', '现行', 'A 婴幼儿 / B 直接接触 / C 非直接接触；「GB 18401-2022」不存在'],
  ['服装吊牌', 'GB/T 5296.4-2012', '现行（推荐性）', '2014-05-01 实施'],
  ['玩具安全', 'GB 6675.1~.4-2025', '现行', '2026-11-01 已实施，新增甲醛/TVOC/短链氯化石蜡等限量；GB 6675-2014 已废止'],
  ['儿童家具', 'GB 28007-2024', '现行', '2026-01-01 已实施，替代 GB 28007-2011'],
  ['化妆品备案', '「省简称+G妆网备字+年份+序号」', '现行', '特殊化妆品是「国妆特字 + G/J + 年份 + 序号」'],
  ['全成分表', '《化妆品标签管理办法》第十二条', '现行', '按含量降序排，≤0.1% 归「其他微量成分」'],
  ['化妆品安全', 'GB 7916-2026', '2028-01-01 实施', '替代 1987 版卫生标准；现在买到的仍是旧标'],
  ['人造板甲醛', 'GB 18580-2025', '现行', '2026-06-01 已实施；板材 E1≤0.124，制品 E0≤0.050 mg/m³'],
  ['无醛 / ENF 级', 'GB/T 39600-2021', '现行（推荐性）', 'E1 / E0 / ENF(≤0.025)；「HENF」无国标支撑'],
  ['宠物食品', 'GB/T 31216 / 31217-2014', '现行（推荐性）', '无强制国标，只有推荐性行标，别按人的食品标准类比'],
]

const GB_WEB = [
  ['查国标全文（不含食品安全国标）', 'openstd.samr.gov.cn/bzgk/std/'],
  ['查食品安全国标（GB 25190/7718/28050 等）', 'sppt.cfsa.net.cn:8086/db'],
  ['查婴配粉注册', 'ypzsx.gsxt.gov.cn/specialfood/'],
  ['查 CCC 证书', 'cx.cnca.cn'],
  ['查能效备案', 'energylabel.com.cn'],
  ['查化妆品备案', 'datasearch.nmpa.gov.cn'],
  ['企业是否真实', 'gsxt.gov.cn'],
  ['团体标准', 'ttbz.org.cn'],
]

function warnLines(today) {
  const soy = today >= '2026-12-01'
    ? '2. GB/T 18186-2025《酱油质量通则》已于 2026-12-01 实施，替代 GB/T 18186-2000；现在还按 2000 版判是错的。'
    : '2. GB/T 18186-2025（酱油）2026-12-01 才实施，现在仍按 2000 版判。'
  const vinegar = today >= '2027-09-01'
    ? '3. GB/T 18187-2026《食醋质量通则》已于 2027-09-01 实施，替代 GB/T 18187-2000。'
    : '3. GB/T 18187-2026（食醋）2027-09-01 才实施，现在仍按 2000 版判。'
  const label = today >= '2027-03-16'
    ? '4. GB 7718 / 28050 的 2025 版和总局令 100 号已于 2027-03-16 实施。'
    : '4. GB 7718 / 28050 的 2025 版和总局令 100 号，2027-03-16 才实施，别拿新规判旧货。'
  return [
    '1. 发布不等于生效：讲标准要说是哪天的哪个状态。',
    soy,
    vinegar,
    label,
    '5. 已废止别再报：GB 4706.1-2005、GB 6675-2014、GB 18580-2017、GB 28007-2011。',
    '6. 「GB 18401-2022」不存在；「HENF」无国标；「A2β≥0.9g」是认证口径，不是团标条款。',
    '7. GB 与 GB/T 效力不同：GB 是强制，GB/T 是推荐，企业可以不执行。',
    `8. 表里是 ${SNAPSHOT_DATE} 的快照；今天是 ${today}，已过 ${daysBetween(SNAPSHOT_DATE, today)} 天，超过 30 天先点官方入口复核。`,
  ].join('\n')
}

function std() {
  const today = todayISO()
  const age = daysBetween(SNAPSHOT_DATE, today)
  const clockWrong = age < 0
  const stale = age > 30
  const ageText = clockWrong
    ? `快照：${SNAPSHOT_DATE}，但设备日期是 ${today}（早于快照），请先检查手机时间。`
    : `快照：${SNAPSHOT_DATE}（距今 ${age} 天）。` + (stale ? '已超过 30 天，报标准号前先点下方官方入口复核。' : '表内状态按今天日期自动计算。')
  return {
    type: 'stack',
    title: '标准号速查',
    children: [
      { type: 'callout', tone: clockWrong || stale ? 'warn' : 'info', text: ageText },
      { type: 'callout', tone: 'warn', text: '报标准号前先看这张表。编一个标准号，比说「我查一下」危害大得多。' },
      { type: 'text', text: '食品', style: { size: 'title', weight: 'bold' } },
      { type: 'table', columns: ['品类', '标准号', '状态', '关键点'], rows: gbFood(today) },
      { type: 'text', text: '电器 / 纺织 / 玩具 / 化妆品 / 家居 / 母婴 / 宠物', style: { size: 'title', weight: 'bold' } },
      { type: 'table', columns: ['项目', '标准 / 依据', '状态', '关键点'], rows: GB_OTHER },
      { type: 'text', text: '官方查询入口', style: { size: 'title', weight: 'bold' } },
      { type: 'table', columns: ['查什么', '网址'], rows: GB_WEB },
      { type: 'callout', tone: 'bad', text: warnLines(today) },
      { type: 'actions', items: [
        { label: '复制警戒线', action: 'copy-warn' },
        { label: '开始选品', action: 'brief', style: 'primary' },
      ] },
    ],
  }
}

export function apply(ctx) {
  // 技能跟着插件走：注册在插件生命周期里，插件停用 → 代码不执行 → 技能不出现。
  // 读不到就跳过（比如只装了插件没带 skill 目录），不要让整个插件挂掉。
  ctx.inject(['skills'], (ctx) => {
    // 旧一点的 DSH 可能没有运行时注册能力，那就只当普通插件用。
    if (typeof ctx.skills?.register !== 'function') {
      ctx.logger.warn('pick-goods skill not loaded: skills.register unavailable')
      return
    }
    let skill
    try {
      skill = readSkill()
    } catch (error) {
      ctx.logger.warn(`pick-goods skill not loaded: ${error?.message ?? error}`)
      return
    }
    ctx.skills.register(skill)
  })

  ctx.inject(['dshGo'], (ctx) => {
    const handlers = {
      brief: () => ({ insert: BRIEF_HEAD }),
      vet: () => ({ insert: CHECK_HEAD }),
      brand: () => ({ insert: BRAND_HEAD }),
      variant: () => ({ insert: VARIANT_HEAD }),
      verify: () => ({ insert: VERIFY_HEAD }),
      favorite: () => ({ insert: FAVORITE_HEAD }),
      'open-book': () => ({ open: 'panel:book' }),
      'open-std': () => ({ open: 'panel:std' }),
      ...Object.fromEntries(Object.entries(BY_CATEGORY).map(([k, v]) => [`cat:${k}`, () => ({ insert: v })])),
      ...Object.fromEntries(Object.entries(SCRIPTS).map(([k, v]) => [`say:${k}`, () => ({ insert: v })])),
      ...Object.fromEntries(Object.entries(PLATFORM).map(([k, p]) => [`plat:${k}`, () => ({ insert: p.text + '\n\n我要买的是：', toast: '已切到' + p.name })])),
    }
    ctx.dshGo.panel('book', { view: () => book(), actions: handlers })
    ctx.dshGo.panel('entry', { view: () => entry(), actions: handlers })
    ctx.dshGo.panel('std', {
      view: () => std(),
      actions: { ...handlers, 'copy-warn': () => ({ copy: warnLines(todayISO()), toast: '警戒线已复制' }) },
    })
  })
}
