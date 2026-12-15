// 英文版用的行业词：类别、标签、主题和公司的英文名。键是 taxonomy.ts、topics.json 里的中文写法或 key；
// 换行业时和它们一起改。网页英文页和英文的公开接口都读这里，没写到的词照原样显示；tests/industry-english.standalone.test.ts 检查都写到了。
import type { CATEGORIES } from "./taxonomy.ts";

type CategoryKey = (typeof CATEGORIES)[number]["key"];

/** 类别：筛选标签、分类 RSS 标题、日报栏目。 */
export const CATEGORY_EN: Record<CategoryKey, { label: string; feedLabel: string; section: string }> = {
  models: { label: "AI models", feedLabel: "AI models", section: "AI models" },
  industry: { label: "Industry news", feedLabel: "Industry news", section: "Industry news" },
  research: { label: "Research", feedLabel: "Research", section: "Research" },
  opinion: { label: "Analysis", feedLabel: "Analysis", section: "Analysis" },
  compute: { label: "Power and computing", feedLabel: "Power and computing", section: "Power and computing" },
  applications: { label: "Applications", feedLabel: "Applications", section: "Applications" },
  procurement: { label: "Procurement and grants", feedLabel: "Procurement and grants", section: "Procurement and grants" },
  policy: { label: "Policy and standards", feedLabel: "Policy and standards", section: "Policy and standards" },
};

/** 标签（含 TAG_DISPLAY 里给读者看的短词）。 */
export const TAG_EN: Record<string, string> = {
  "其他": "Other",
  "大模型发布": "Model releases",
  "产品/平台": "Products and platforms",
  "场景应用": "Applications",
  "招标/中标": "Tenders and awards",
  "试点示范": "Pilot projects",
  "政策/规划": "Policy and planning",
  "标准规范": "Standards",
  "算电协同": "Computing and power coordination",
  "研究/论文": "Research and papers",
  "开源/数据集": "Open source and datasets",
  "观点/解读": "Analysis and commentary",
  "项目前期": "Project planning",
  "申报通知": "Calls for applications",
  "非AI/普通电力": "General power industry",
  "智能巡检": "Intelligent inspection",
  "无人机": "Drones",
  "电力机器人": "Power industry robotics",
  "AI视觉": "Computer vision",
  "调度": "Grid dispatch",
  "功率预测": "Power forecasting",
  "负荷预测": "Load forecasting",
  "设备运维": "Equipment maintenance",
  "输电": "Transmission",
  "变电": "Substations",
  "配网": "Distribution networks",
  "新能源": "Renewables",
  "储能": "Energy storage",
  "虚拟电厂": "Virtual power plants",
  "电力市场": "Electricity markets",
  "营销客服": "Sales and customer service",
  "安全生产": "Workplace safety",
  "基建施工": "Infrastructure construction",
  "数字孪生": "Digital twins",
  "智能体": "AI agents",
  "知识库/RAG": "Knowledge bases and RAG",
  "算力/数据中心": "Computing and data centers",
  "网络与数据安全": "Cybersecurity and data security",
  "计量/用电": "Metering and consumption",
  "视频监控": "Video monitoring",
  "近电预警": "Electrical proximity warnings",
  "边缘计算": "Edge computing",
  "智慧工地": "Smart construction sites",
  "质量管控": "Quality control",
  "行业动态": "Industry news",
};

export const TOPIC_EN: Record<string, { name: string; definition: string }> = {
  "sgcc": { name: "State Grid", definition: "Grid projects, procurement and the Guangming power model." },
  "csg": { name: "China Southern Power Grid", definition: "Grid operations, digital services and the Da Wa Te power model." },
  "nea": { name: "National Energy Administration", definition: "Energy policy, pilot programs and regulatory updates." },
  "ndrc": { name: "National Development and Reform Commission", definition: "National plans, market reforms and infrastructure policy." },
  "cec": { name: "China Electricity Council", definition: "Industry standards, statistics and research." },
  "generation-groups": { name: "Power producers", definition: "AI applications and procurement across major generation groups." },
  "nari": { name: "NARI", definition: "Grid automation, protection and dispatch technologies." },
  "huawei": { name: "Huawei", definition: "Power industry solutions, digital power and Pangu models." },
  "baidu": { name: "Baidu", definition: "Energy applications of ERNIE models and Baidu AI Cloud." },
  "alibaba": { name: "Alibaba Cloud", definition: "Qwen models and cloud services for the power sector." },
  "deepseek": { name: "DeepSeek", definition: "Model releases and applications in power systems." },
  "inspection": { name: "Intelligent inspection", definition: "Drones, robotics and computer vision for asset inspection." },
  "dispatch": { name: "Dispatch and forecasting", definition: "Load and generation forecasts and grid dispatch." },
  "maintenance": { name: "Equipment maintenance", definition: "Asset monitoring, diagnostics and predictive maintenance." },
  "distribution": { name: "Distribution and consumption", definition: "Distribution networks, metering and customer service." },
  "new-energy": { name: "Renewables and storage", definition: "Renewable generation and energy storage projects." },
  "vpp-market": { name: "Virtual power plants and markets", definition: "Demand response, aggregation and electricity trading." },
  "safety-construction": { name: "Safety and construction", definition: "Workplace safety and infrastructure projects." },
  "digital-twin": { name: "Digital twins", definition: "Models and simulations of grids and power equipment." },
  "agents-rag": { name: "Agents and knowledge bases", definition: "AI assistants and knowledge retrieval in power companies." },
  "compute-power": { name: "Computing and power", definition: "Power supply for computing infrastructure and coordinated scheduling." },
  "security": { name: "Data and network security", definition: "Cybersecurity and data protection for energy systems." },
  "model-releases": { name: "Model releases", definition: "New models and major updates." },
  "products": { name: "Products and platforms", definition: "Product launches and platform updates." },
  "cases": { name: "Deployments", definition: "AI systems deployed in the field." },
  "procurement": { name: "Tenders and awards", definition: "Power industry procurement notices and contract awards." },
  "pilots": { name: "Pilot programs", definition: "Demonstrations and calls for pilot projects." },
  "policy": { name: "Policy and planning", definition: "Policy announcements and long-term plans." },
  "standards": { name: "Standards", definition: "Technical standards and requests for comment." },
  "research": { name: "Research", definition: "Research papers, open models and datasets." },
  "opinions": { name: "Analysis", definition: "Expert opinions and industry commentary." },
};

export const TOPIC_GROUP_EN: Record<string, { name: string; blurb: string }> = {
  company: { name: "Organizations", blurb: "Follow utilities, regulators and technology providers." },
  field: { name: "Applications", blurb: "Explore inspection, dispatch, generation forecasting and more." },
  genre: { name: "Content types", blurb: "Browse releases, tenders, policy, research and analysis." },
};

export const RELEASE_UNIT_EN = { one: "new model", many: "new models" };
