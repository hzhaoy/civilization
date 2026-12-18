import fs from "node:fs";
import path from "node:path";
import type { Episode } from "../src/types.ts";
import { promotionFile, readPromotionEntries } from "./entity-registry.ts";

export interface TopicDefinition {
  readonly name: string;
  readonly parentTheme: "制度演化" | "权力交接" | "文明碰撞" | "人物命运";
  readonly summary: string;
  readonly question: string;
}

export const topicDefinitions = [
  {
    name: "皇权与政治合法性",
    parentTheme: "权力交接",
    summary: "追踪皇位、名分、仪式与政治责任如何共同制造或消耗统治合法性。",
    question: "皇帝拥有最高名义权力之后，为什么仍要不断解释自己凭什么统治？",
  },
  {
    name: "官僚制度与选官",
    parentTheme: "制度演化",
    summary: "观察科举、宰相、台谏和官僚分工怎样改变国家的信息与决策能力。",
    question: "国家如何选出、约束并协调替它做决定的人？",
  },
  {
    name: "财政货币与商业",
    parentTheme: "制度演化",
    summary: "连接税收、货币、信用、贸易和公共支出，理解国家与市场如何彼此塑造。",
    question: "财政工具为什么常在解决一个问题时，又把成本转移给另一群人？",
  },
  {
    name: "改革、党争与政治沟通",
    parentTheme: "权力交接",
    summary: "从庆历新政到王安石变法，分析改革方案怎样在组织、舆论和派系竞争中变形。",
    question: "一项看似合理的改革，为什么会在执行和对抗中变成另一种东西？",
  },
  {
    name: "战争、边防与外交",
    parentTheme: "文明碰撞",
    summary: "从战役、军制、边防和谈判进入多国竞争，区分账面实力与实际组织能力。",
    question: "国家的资源优势怎样才能真正转化成战场和谈判桌上的优势？",
  },
  {
    name: "辽宋夏金多国秩序",
    parentTheme: "文明碰撞",
    summary: "把辽、宋、西夏、金与高丽放在同一张关系网中，理解边界、盟约和制度互鉴。",
    question: "没有单一霸主时，多国如何通过战争、贸易、礼仪和盟约维持秩序？",
  },
  {
    name: "城市、交通与国家工程",
    parentTheme: "制度演化",
    summary: "从开封、运河、黄河和基础设施理解人口聚集、物流网络与国家能力。",
    question: "一座城市或一项工程，如何把分散的人口、资源与制度连接成文明杠杆？",
  },
  {
    name: "法律、司法与社会治理",
    parentTheme: "制度演化",
    summary: "从案件、刑罚和地方治理观察抽象规则怎样进入具体人的生活。",
    question: "法律面对情理、权力和社会后果时，怎样保持可执行又不失正当性？",
  },
  {
    name: "宗教、礼仪与政治象征",
    parentTheme: "文明碰撞",
    summary: "分析封禅、祭祀、宗教组织与公共象征如何参与权力建构和群体认同。",
    question: "信仰与仪式什么时候是精神生活，什么时候又成为政治技术？",
  },
  {
    name: "文学、艺术与知识传播",
    parentTheme: "人物命运",
    summary: "连接文章、诗词、书画、印刷与经典形成，观察作品如何跨越时代继续行动。",
    question: "作品为何会脱离作者的原始处境，进入更长久的传播和解释网络？",
  },
  {
    name: "家族、婚姻与社会流动",
    parentTheme: "人物命运",
    summary: "从婚姻、家族、世家和继承关系理解个人选择背后的社会结构。",
    question: "家庭与家族怎样同时提供资源、身份和难以摆脱的约束？",
  },
  {
    name: "欧亚文明与跨区域交流",
    parentTheme: "文明碰撞",
    summary: "把宋代放回欧亚大陆，比较制度、宗教、战争和贸易在不同区域的同步变化。",
    question: "相距遥远的社会为何会在相近时期面对相似难题，又给出不同答案？",
  },
] as const satisfies readonly TopicDefinition[];

export const topicNames = topicDefinitions.map((topic) => topic.name);

export interface EpisodeTopicSelection {
  readonly primaryTopic: string;
  readonly secondaryTopics: readonly string[];
}

export function episodeTopics(episode: EpisodeTopicSelection): string[] {
  return [episode.primaryTopic, ...episode.secondaryTopics];
}

export type EntityDefinitionType = "人物" | "地点" | "制度" | "事件";

export interface EntityDefinition {
  readonly name: string;
  readonly type: EntityDefinitionType;
  readonly aliases: readonly string[];
  readonly summary: string;
  readonly lens: string;
  readonly includes?: readonly string[];
  readonly relatedConcepts?: readonly string[];
}

const coreEntityDefinitions = [
  { name: "宋真宗", type: "人物", aliases: ["赵恒"], summary: "北宋第三位皇帝，其统治连接澶渊之盟、天书封禅与文官政治的早期定型。", lens: "把他放在战争后的合法性焦虑、君臣协作与制度惯性中阅读。" },
  { name: "宋仁宗", type: "人物", aliases: ["赵祯"], summary: "北宋第四位皇帝，长期统治成为观察宽容政治、官僚制衡和改革困境的重要窗口。", lens: "重点区分个人性格、皇权边界与成熟官僚体系各自发挥的作用。" },
  { name: "王安石", type: "人物", aliases: ["介甫", "王荆公"], summary: "北宋政治家与思想家，熙宁变法的核心设计者，也是改革目标与执行后果分离的典型人物。", lens: "同时观察问题诊断、制度设计、用人网络和反对意见之间的张力。" },
  { name: "司马光", type: "人物", aliases: ["君实", "司马温公"], summary: "北宋政治家与史学家，在新旧法争论、政治伦理和历史书写中都具有持续影响。", lens: "不要只把他当作改革反对者，还要观察其知识方法和责任观。" },
  { name: "苏轼", type: "人物", aliases: ["苏东坡"], summary: "北宋文人、官员与公共人物，其跨地域经历连接党争、地方治理、创作和日常生活。", lens: "从制度处境与个人创造力的相互作用，而非单一的旷达标签进入。" },
  { name: "欧阳修", type: "人物", aliases: ["六一居士"], summary: "北宋文坛与政坛枢纽人物，连接古文运动、史学、科举和士大夫网络。", lens: "观察文化权威如何通过编辑、评价、提携和制度位置形成。" },
  { name: "宋神宗", type: "人物", aliases: ["赵顼"], summary: "北宋第六位皇帝，是熙宁变法的政治发动者，也是理解皇帝与改革集团关系的核心人物。", lens: "区分改革意愿、最高决策权和行政控制力并非同一件事。" },
  { name: "宋徽宗", type: "人物", aliases: ["赵佶"], summary: "北宋第八位皇帝，其艺术、权术与用人共同进入北宋末年的制度失衡。", lens: "把个人偏好放进信息过滤、责任结构和边疆危机中综合理解。" },
  { name: "范仲淹", type: "人物", aliases: ["希文"], summary: "北宋政治家与文人，连接边防、庆历新政、士大夫伦理和家族组织。", lens: "从跨岗位实践理解其改革判断，而不只停留在名篇和道德形象。" },
  { name: "章惇", type: "人物", aliases: ["子厚"], summary: "北宋后期重要政治家，其强硬治理与新旧党争经历展示能力、立场和历史评价的复杂关系。", lens: "区分政策能力、政治手段与后世标签，避免用奸忠二分代替分析。" },
  { name: "蔡京", type: "人物", aliases: [], summary: "北宋末年宰相，既参与财政与福利扩张，也深陷权力集中和责任失灵。", lens: "把政策工具、皇帝偏好、官僚激励和道德评价拆开观察。" },
  { name: "寇准", type: "人物", aliases: ["寇莱公"], summary: "北宋初年政治家，在澶渊之盟和多次罢相中呈现决断力与政治生存能力的张力。", lens: "比较危机决策中的正确选择与常态政治中的协作成本。" },
  { name: "开封", type: "地点", aliases: ["汴京", "汴梁"], summary: "北宋都城及其城市网络，是理解人口、物流、消费、治安和中央政治的关键空间。", lens: "把城市作为依赖运河、财政与行政协作的系统，而不是静态背景。" },
  { name: "科举", type: "制度", aliases: ["科举制"], summary: "以考试选官为核心的制度网络，持续重塑教育、家族策略、地域流动和政治文化。", lens: "同时观察开放机会、评价标准、备考产业和新的身份壁垒。", includes: ["殿试", "糊名", "誊录", "锁院", "科举诗赋"], relatedConcepts: ["士大夫政治", "古文运动", "雕版印刷"] },
  { name: "王安石变法", type: "事件", aliases: ["熙宁变法"], summary: "北宋熙宁年间启动的系统改革，涉及财政、军事、教育和基层治理。", lens: "沿着目标、工具、执行者、受影响群体和反馈机制逐层阅读。", includes: ["青苗法", "募役法", "市易法", "保甲法", "方田均税法", "科举改革"], relatedConcepts: ["王安石", "宋神宗", "新旧党争"] },
] as const satisfies readonly EntityDefinition[];

const promotedEntityDefinitions = [
  promoted("常备军", "制度", "平时也由财政持续供养的军队。", "把养兵的财力、开封的消费和战场上能否按时发饷放在一起观察。", [], [], ["禁军"]),
  promoted("常胜军", "制度", "郭药师率领的部队，曾归宋驻守燕京，后转投金朝。", "追踪降将如何从朝廷对其他人的承诺推测自己的前途。", [], [], ["郭药师", "燕京", "张觉事件"]),
  promoted("宋钦宗", "人物", "北宋末代皇帝，仓促继位后两度面对金军围城。", "对照议和条件、任免和战守命令，辨认新君何时能够自行决定目标。", ["赵桓"]),
  promoted("宋高宗", "人物", "南宋初年的皇帝，在辗转避敌中重建朝廷、财政与军队。", "对照保全皇统、争取士人和供养军队所需的不同条件。", ["赵构"]),
  promoted("孟太后", "人物", "宋哲宗的皇后，靖康后两度临时主持朝局并归政。", "留意太后的名号、诏书与撤帘时点怎样影响人们对皇位的承认。", ["元祐太后", "孟皇后"]),
  promoted("天祚帝", "人物", "辽朝最后一位皇帝，其逃亡与被俘牵动辽、金、宋三方。", "比较皇帝失去军队、都城和号召力的次序。", ["耶律延禧"]),
  promoted("宗泽", "人物", "靖康后主持开封防务、联络北方义军的东京留守。", "把他的还都请求和招安做法放在同一个时间窗口中理解。"),
  promoted("岳飞", "人物", "由基层战阵中崛起的南宋将领，参与平乱直至收复襄阳一带。", "从兵权、军功和朝廷的信任追踪一支能战之军如何形成。"),
  promoted("李清照", "人物", "宋代词人，与赵明诚共同搜求金石，在流离中写下《金石录后序》。", "比较诗词、亲历记述和收藏取舍中的个人选择。", ["易安居士"]),
  promoted("燕京", "地点", "辽的南京，也是宋金联手灭辽后争夺的城池。", "把城池交割、当地居民的归属与实际能否守城分开考察。"),
  promoted("中山府", "地点", "由定州升格的河北重镇，宋金交涉中的三镇之一。", "从升府、许割到继续守城，看名义与实地控制怎样分离。"),
  promoted("扬州", "地点", "南北水路相接的城市，南宋初年高宗曾驻跸于此。", "追问便利的交通和钱粮如何改变战时朝廷的选择。"),
  promoted("江南", "地点", "长江以南的财赋重地，宋室南渡后逐渐承担供养朝廷与驻军的任务。", "沿物产、税收与驻军的流向，观察同一片土地如何从供给腹地变成政治中心。"),
  promoted("苏州", "地点", "从义庄到应奉局，再到战时的田产管理，苏州留下多种地方治理经验。", "比较宗族、朝廷和地方官怎样安排财物的归属与用途。", ["平江府"]),
  promoted("枢密院", "制度", "宋代掌管军务的中枢机构。", "追踪用将、军令和具体守御事务分别落在谁手上。", [], [], ["禁军", "宰相制度"]),
  promoted("岁币", "制度", "宋与邻国在议和中约定的年度给付。", "将支付规模、边防态势与对方继续开战的收益放在一起衡量。", [], [], ["澶渊之盟"]),
  promoted("靖康之变", "事件", "金军两围开封、徽钦二帝被掳、北宋覆亡的一连串变故。", "比较城防、和议、皇统与百姓生活变化的不同时间线。", ["靖康之耻"], ["开封保卫战", "徽钦二帝北迁"], ["宋钦宗", "孟太后", "宋高宗"]),
  promoted("北宋", "地点", "公元1000年开篇至靖康之变前的主要政治与空间背景。", "把它作为政权与空间语境，而不是无差别的地名标签。"),
  promoted("苏辙", "人物", "北宋官员与文人，苏轼之弟，长期卷入变法、党争与贬谪。", "比较兄弟关系、政策判断与官僚角色怎样共同塑造其选择。"),
  promoted("洛阳", "地点", "北宋重要城市，也是旧党退居、文化记忆与历史书写的节点。", "观察它与开封之间的政治距离、城市网络和象征差异。"),
  promoted("宋哲宗", "人物", "北宋第七位皇帝，其亲政连接元祐更化逆转与绍圣清算。", "沿继承、摄政、父辈遗产和党争身份化理解其统治。", ["赵煦"]),
  promoted("皇位继承", "制度", "皇室通过血缘、过继、名分和会议安排最高权力转移的制度组合。", "区分法理名分、实际联盟和信息控制三条继承链。", [], ["过继", "立储", "继承会议"], ["垂帘听政", "祖宗家法"]),
  promoted("祖宗之法", "制度", "以开国以来的制度惯例和政治原则约束新决策的合法性语言。", "区分经验积累形成的制度克制、对现实改革的约束与后世重新解释。", ["祖宗家法"], ["开国惯例", "制度连续性"], ["皇权", "台谏"]),
  promoted("王旦", "人物", "宋真宗朝长期任相的文臣，是观察君臣信任与宰相责任的关键人物。", "同时考察稳定协调的贡献和过度顺从可能造成的信息代价。"),
  promoted("富弼", "人物", "北宋重臣，经历外交、庆历新政与王安石变法初期。", "比较外交能力、改革立场与退出中枢的政治含义。"),
  promoted("宰相制度", "制度", "围绕中书、门下、参知政事等职位形成的最高文官协调机制。", "不要只看官名，重点追踪议事权、封驳权与最终责任。", ["宰相"], ["同中书门下平章事", "参知政事", "宰执会议"], ["台谏", "皇权"]),
  promoted("雕版印刷", "制度", "以雕刻书版复制文本的知识基础设施。", "从成本、市场、审查和经典形成共同考察传播效果。", [], ["书版", "出版市场"], ["活字印刷", "古文运动"]),
  promoted("韩琦", "人物", "北宋重臣，经历边防、庆历新政与英宗继承。", "观察跨朝任职如何积累政治资本，也形成路线与责任约束。"),
  promoted("李元昊", "人物", "西夏开国皇帝，通过称帝、制度建设与战争重塑多国关系。", "区分内部建国、外部名分和谈判策略。", ["元昊"]),
  promoted("台谏", "制度", "宋代御史与谏官构成的监督、纠错和舆论机制。", "比较独立表达、派系动员和程序制衡之间的边界。", ["台谏制度"], ["御史台", "谏官"], ["宰相制度", "祖宗家法"]),
  promoted("垂帘听政", "制度", "太后在幼主或权力过渡期主持政务的摄政安排。", "同时观察临时授权、还政预期和母族风险。", [], ["太后摄政", "还政"], ["皇位继承"]),
  promoted("范纯仁", "人物", "范仲淹之子，北宋后期官员，以党争中的中间立场著称。", "考察家族伦理、政策分歧和派系压力如何限制中间道路。"),
  promoted("禁军", "制度", "由中央直接掌握的常备军体系，是宋代军政结构的重要支柱。", "连接财政负担、将兵关系、首都防卫和边疆动员。"),
  promoted("辽圣宗", "人物", "辽朝皇帝，其统治连接澶渊之盟、高丽战争与多轨治理。", "比较长期统治、跨族群治理与继承安排。", ["耶律隆绪"]),
  promoted("吕夷简", "人物", "仁宗前期重要宰相，处于后宫、台谏与庆历政治交汇处。", "观察长期任相的协调能力与党争标签如何同时形成。"),
  promoted("沈括", "人物", "北宋官员与知识人，《梦溪笔谈》作者。", "把科学观察放回仕途、工程、边防和知识共同体。", ["沈存中"]),
  promoted("王钦若", "人物", "宋真宗朝重臣，参与天书封禅与宰相政治。", "区分个人迎合、皇帝需求和制度激励各自的作用。"),
  promoted("曾布", "人物", "新法阵营的重要官员，历经神宗、哲宗与徽宗朝权力转换。", "追踪政策能力、派系身份和继承会议中的位置变化。"),
  promoted("澶州", "地点", "澶渊之战与议和发生的黄河沿线战略节点。", "把地理位置、皇帝亲征和外交谈判放在同一现场。"),
  promoted("丁谓", "人物", "真宗后期宰相，以行政能力、宫廷工程和政治倾轧著称。", "拆分解决问题的能力、手段边界与后世道德评价。"),
  promoted("杭州", "地点", "宋代东南重要城市，连接地方治理、水利、文化与商业。", "比较首都之外的城市能力和地方实践。"),
  promoted("河北", "地点", "北宋北部边防与宋辽互动的核心区域。", "从城防、民生、交通和长期和平共同理解边境。"),
  promoted("雷州", "地点", "宋代南方贬谪网络中的重要节点。", "观察地理距离怎样转化为政治惩罚、信息隔离和人物经验。"),
  promoted("刘太后", "人物", "宋真宗皇后、仁宗朝摄政者，是北宋权力平稳交接的核心人物。", "比较实际权力、称帝边界、还政压力和后世评价。", ["章献明肃皇后"]),
  promoted("润州", "地点", "北宋东南交通与官员流动中的城市节点。", "通过任职、迁徙和文化网络理解地方城市的连接作用。"),
  promoted("司马迁", "人物", "西汉史学家，在宋代史学与人物评价讨论中反复被引用。", "区分历史书写的方法传统与后世借用其权威的方式。"),
  promoted("文彦博", "人物", "北宋跨仁宗至哲宗朝的资深重臣。", "观察政治长寿、元老角色与不同改革阶段的关系。"),
  promoted("西夏", "地点", "宋辽之间的重要政权与地缘空间。", "把它作为制度、贸易、战争和身份建构共同作用的政治体。", ["大夏"]),
  promoted("新旧党争", "制度", "围绕新法及其政治遗产形成并逐步身份化的长期派系冲突。", "从具体政策分歧追踪到名单、清算与代际记忆。", [], ["熙宁变法", "元祐更化", "绍圣更化", "元祐党人碑"], ["王安石变法", "台谏"]),
  promoted("包拯", "人物", "北宋官员，后世司法与清官叙事的核心人物。", "区分历史官员、制度实践和层累形成的文化形象。", ["包公"]),
  promoted("蔡确", "人物", "神宗、哲宗之际的宰相，其命运连接新旧党争与文字罪。", "比较政治立场、司法手段和身后翻案。"),
  promoted("程颐", "人物", "北宋思想家，理学形成与元祐政治的重要参与者。", "把学术主张、师生网络和政治礼法争论结合起来。"),
  promoted("佛教", "制度", "跨区域宗教传统，在北宋思想、艺术与社会生活中持续存在。", "观察宗教组织、思想竞争和本土化表达。"),
  promoted("古文运动", "制度", "以文体改革、经典重释和人才网络推动的文化运动。", "把文风、选官、出版与道统建构放在同一传播系统。", [], ["韩柳古文", "唐宋八大家", "嘉祐二年科举"], ["科举", "雕版印刷"]),
  promoted("横山", "地点", "宋夏边境的重要山地与战略区域。", "从地形、堡寨、族群与补给理解边疆争夺。"),
  promoted("黄庭坚", "人物", "北宋诗人与书法家，江西诗派的重要源头。", "观察创作方法、师友网络、党禁和后世流派建构。", ["山谷道人"]),
  promoted("惠州", "地点", "苏轼等官员的南方贬谪地。", "连接政治惩罚、地方生活和文化创作。"),
  promoted("江西", "地点", "宋代区域文化、科举与诗派形成的重要空间。", "观察地域网络如何转化为教育与文学影响。"),
  promoted("辽朝", "地点", "契丹建立的多族群政权及其政治空间。", "把政权、疆域与多轨治理结合，而不只视为宋朝对手。", ["大辽"]),
  promoted("辽兴宗", "人物", "辽朝皇帝，其时期连接宋辽关系、皇族政治与西夏互动。", "观察继承、太后政治和多国外交。", ["耶律宗真"]),
  promoted("三司", "制度", "宋代主管财政收支的重要中央机构。", "从财政信息、部门分工和皇帝决策理解其能力边界。"),
  promoted("士大夫政治", "制度", "由科举官僚、公共议论和政治伦理共同形成的治理秩序。", "同时观察开放讨论、身份壁垒与派系化风险。", [], ["文官政治", "士大夫共治"], ["科举", "台谏"]),
  promoted("四川", "地点", "宋代西南区域及其财政、交通与地方治理空间。", "从行政拆分、边缘整合、茶政和纸币创新理解区域治理。", ["川峡"]),
  promoted("童贯", "人物", "宋徽宗朝宦官将领，连接西北军功、宫廷授权与联金攻辽。", "区分个人能力、非正式授权和制度失控。"),
  promoted("完颜阿骨打", "人物", "金朝建立者，领导女真反辽并重组军事政治组织。", "观察小型组织凝聚、联盟扩张和建国转型。", ["金太祖"]),
  promoted("王曾", "人物", "北宋前期宰相与科举名臣。", "连接选官声望、宰相责任和真宗仁宗之际的政治过渡。"),
  promoted("乌台诗案", "事件", "苏轼因诗文遭到审讯和贬谪的政治案件。", "从表达解释、司法程序、党争环境与后续记忆共同阅读。", [], ["御史台审讯", "苏轼贬黄州"], ["台谏", "新旧党争"]),
  promoted("向太后", "人物", "神宗皇后，哲宗、徽宗交接中的关键太后。", "观察继承会议、还政与宫廷联盟。", ["钦圣宪肃皇后"]),
  promoted("萧太后", "人物", "辽朝多位摄政皇后的统称性入口。", "进入具体单集时区分不同人物，同时比较契丹后族与摄政制度。", [], ["萧绰", "萧耨斤", "萧观音"], ["垂帘听政", "辽朝"]),
  promoted("张方平", "人物", "北宋财政与政治重臣，跨仁宗至神宗朝。", "观察专业判断、改革预警与地方任职。"),
  promoted("赵匡胤", "人物", "宋朝开国皇帝，其制度遗产长期影响文武关系与都城格局。", "区分开国叙事、实际制度演化和后世祖宗家法。", ["宋太祖"]),
  promoted("朱熹", "人物", "南宋思想家，在北宋儒学、历史正统与经典形成叙事中反复出现。", "区分其对北宋材料的后见重构与自身思想影响。"),
] as const satisfies readonly EntityDefinition[];

const curated: readonly EntityDefinition[] = [
  ...coreEntityDefinitions,
  ...promotedEntityDefinitions,
];

export const entityPromotionMinEpisodes = 4;

// Keep automatic, threshold-based additions as data. Only a reviewed code
// change can define aliases or merge previously distinct identities.
export function entityRegistry(root: string) {
  const saved: unknown = JSON.parse(fs.readFileSync(path.join(root, promotionFile), "utf8"));
  const additions = readPromotionEntries(saved, curated);
  return { additions, definitions: [...curated, ...additions] as readonly EntityDefinition[] };
}

export const entityDefinitions = entityRegistry(path.resolve(import.meta.dir, "..")).definitions;

function promoted(
  name: string,
  type: EntityDefinitionType,
  summary: string,
  lens: string,
  aliases: readonly string[] = [],
  includes: readonly string[] = [],
  relatedConcepts: readonly string[] = [],
): EntityDefinition {
  return {
    name,
    type,
    aliases,
    summary,
    lens,
    ...(includes.length > 0 ? { includes } : {}),
    ...(relatedConcepts.length > 0 ? { relatedConcepts } : {}),
  };
}

const canonicalNames = new Map<string, string>();
for (const entity of entityDefinitions) {
  for (const name of [entity.name, ...entity.aliases]) {
    const key = entity.type + ":" + name;
    const previous = canonicalNames.get(key);
    if (previous && previous !== entity.name) throw new Error(`Conflicting entity alias ${key}`);
    canonicalNames.set(key, entity.name);
  }
}

export function canonicalizeEntity(type: EntityDefinitionType, value: string): string {
  return canonicalNames.get(type + ":" + value) ?? value;
}

// Count a canonical identity only once per year, including aliases in the same chapter.
export function entityOccurrences(
  episodes: readonly (Pick<Episode, "year"> & Partial<Pick<Episode, "people" | "places" | "institutions" | "events">>)[],
  registered?: ReadonlySet<string>,
) {
  const buckets = [
    ["people", "人物"],
    ["places", "地点"],
    ["institutions", "制度"],
    ["events", "事件"],
  ] as const;
  const byName = new Map<string, { name: string; type: EntityDefinitionType; years: number[] }>();

  for (const episode of episodes) {
    for (const [field, type] of buckets) {
      for (const value of episode[field] ?? []) {
        const name = canonicalizeEntity(type, value);
        const key = `${type}:${name}`;
        if (registered && !registered.has(key)) continue;
        const current = byName.get(key) ?? { name, type, years: [] };
        current.years.push(episode.year);
        byName.set(key, current);
      }
    }
  }

  return [...byName.values()].map((item) => ({
    ...item, years: [...new Set(item.years)].sort((a, b) => a - b),
  }));
}
