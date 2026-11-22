# 221B Web Frontend - AI-UI Features

Vue 3前端应用，为反洗钱调查平台提供AI增强能力。

---

## ✨ 新增AI功能 (2024-11-22)

### 🕵️ 图谱AI智能解读
- **位置**: 案件详情 → 图tab页
- **功能**: 
  - 自动识别风险模式（分层洗钱、化整为零等）
  - 标注高/中风险节点（红色/橙色光晕 + 🤖图标）
  - 智能分组圈选（疑似钱骡账户集群、PEP关联网络）
  - 关键资金链路高亮（红色动画流动线）
  - AI解读侧边面板（风险节点列表、分组说明、路径详情）
- **特色**: 双轨制设计，AI增强层可随时显示/隐藏，不影响基础图谱

### ⚡ 案件AI快速预览
- **位置**: 案件列表，每行右侧紫色闪电按钮
- **功能**:
  - 无需打开详情即可查看AI生成的案件摘要
  - 风险评分、关键要点、风险指标、AI建议
  - 快速判断案件优先级
- **体验**: 0.8秒加载，模态框美观专业

### 🎨 AI视觉设计系统
- AI主题色: 紫色渐变 (#667eea → #764ba2)
- 风险色阶: 高/中/低 (红/橙/绿)
- 动画效果:
  - 分组椭圆呼吸动画
  - 关键路径流动动画
  - 风险节点脉冲高亮
- 统一的"AI生成"徽章标识

---

## 📁 项目结构

```
221b-web/
├── src/
│   ├── components/
│   │   ├── shared/              # 共享组件
│   │   │   ├── AIBadge.vue               # AI生成标识徽章
│   │   │   ├── AILoadingIndicator.vue    # AI加载动画
│   │   │   └── StreamingText.vue         # 流式文本显示
│   │   └── ai/                  # AI功能组件
│   │       ├── AIGraphAnalysisPanel.vue  # 图谱AI解读面板
│   │       └── AIQuickPreview.vue        # 案件快速预览弹窗
│   ├── composables/
│   │   ├── useAIMock.js         # Mock AI数据生成器
│   │   └── useAIGraph.js        # 图谱AI增强逻辑
│   ├── services/
│   │   └── aiApi.js             # AI-Agent API封装 (待P2实现)
│   ├── App.vue                  # 主应用
│   ├── CaseList.vue             # 案件列表 (新增AI预览按钮)
│   ├── CaseDetail.vue           # 案件详情
│   ├── TabGraph.vue             # 图谱tab (集成AI增强层)
│   ├── TabSummary.vue           # 摘要tab
│   ├── TabEvidence.vue          # 证据tab
│   ├── TabTrace.vue             # 资金tab
│   ├── TabTimeline.vue          # 时间线tab
│   ├── session.js               # 全局状态
│   ├── api.js                   # Go后端API
│   └── main.js
├── public/
├── index.html
├── package.json
├── vite.config.js               # 配置@别名
└── README.md
```

---

## 🚀 快速开始

### 安装依赖
```bash
npm install
```

### 开发模式
```bash
npm run dev
# 访问 http://127.0.0.1:5173
```

### 生产构建
```bash
npm run build
# 输出到 dist/
```

### 预览生产版本
```bash
npm run preview
```

---

## 🎯 开发指南

### 添加新的AI功能

1. **创建Mock数据生成函数** (`composables/useAIMock.js`):
```javascript
export function generateNewAIFeature(params) {
  return new Promise((resolve) => {
    setTimeout(() => {
      resolve({
        // Mock数据结构
      })
    }, 1000)
  })
}
```

2. **创建AI组件** (`components/ai/NewFeature.vue`):
```vue
<script setup>
import AIBadge from '../shared/AIBadge.vue'
import AILoadingIndicator from '../shared/AILoadingIndicator.vue'
import { generateNewAIFeature } from '../../composables/useAIMock.js'

const props = defineProps({ /* ... */ })
const loading = ref(false)
const result = ref(null)

async function analyze() {
  loading.value = true
  result.value = await generateNewAIFeature(props.params)
  loading.value = false
}
</script>

<template>
  <div>
    <AIBadge variant="warning" />
    <AILoadingIndicator v-if="loading" />
    <!-- 结果展示 -->
  </div>
</template>
```

3. **集成到对应Tab页**:
```vue
<script setup>
import NewFeature from './components/ai/NewFeature.vue'

const showFeature = ref(false)
</script>

<template>
  <section>
    <button @click="showFeature = true">🤖 AI新功能</button>
    <NewFeature v-if="showFeature" @close="showFeature = false" />
  </section>
</template>
```

### 样式规范

**AI按钮**:
```css
.btn-ai {
  padding: 0.5rem 1rem;
  border: 2px solid #667eea;
  background: white;
  color: #667eea;
  border-radius: 6px;
  font-weight: 600;
  transition: all 0.2s;
}

.btn-ai:hover {
  background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
  color: white;
}
```

**风险色阶**:
```css
.risk-high { background: #fee2e2; color: #991b1b; }
.risk-medium { background: #fef3c7; color: #92400e; }
.risk-low { background: #d1fae5; color: #065f46; }
```

---

## 🧪 测试

### 功能测试清单
- [ ] 图谱AI分析按钮点击 → 1.2秒后显示结果
- [ ] AI增强层开关 → 图层正确切换
- [ ] 点击面板节点 → 图谱高亮3秒
- [ ] 案件列表⚡按钮 → 弹出快速预览
- [ ] 快速预览加载 → 0.8秒后显示内容
- [ ] 导出分析结果 → 下载JSON文件

### 性能目标
- 图谱AI分析: <1.5秒
- 快速预览: <1秒
- SVG渲染: 100节点 <300ms
- 动画流畅: 60fps

---

## 🐛 故障排查

### Vite构建错误
```bash
# 清理缓存
rm -rf .vite dist node_modules
npm install
npm run build
```

### 路径别名不识别
检查`vite.config.js`:
```javascript
import path from 'path'

export default defineConfig({
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src')
    }
  }
})
```

### Mock数据不显示
1. 检查浏览器控制台错误
2. 确认组件正确导入Mock函数
3. 验证数据结构与组件props匹配

---

## 📚 相关文档

- [AI-UI实施计划](../docs/ai-ui-implementation-plan.md)
- [AI-UI实施进展](../docs/ai-ui-implementation-progress.md)
- [AI-UI演示指南](../docs/ai-ui-demo-guide.md)
- [原设计文档](../docs/ai-ui/design.md)

---

## 🛣️ 开发路线图

### ✅ P0 已完成 (2024-11-22)
- 图谱AI智能解读
- 案件AI快速预览
- AI基础组件库
- Mock数据生成器

### 🔄 P1 进行中
- AI Copilot对话面板
- AI生成研判报告
- AI风险重评估
- 证据智能分析

### 📅 P2 计划
- 对接221b-ai-agent真实API
- SSE流式响应
- 错误降级策略
- 性能优化

---

## 🤝 贡献指南

### 代码规范
- 使用Vue 3 Composition API (`<script setup>`)
- 组件名PascalCase，文件名与组件名一致
- Props使用camelCase，emits使用kebab-case
- CSS使用scoped避免全局污染
- 异步操作添加loading和error状态

### Git提交规范
```
feat: 添加图谱AI智能解读功能
fix: 修复快速预览弹窗关闭问题
docs: 更新README AI功能说明
style: 调整AI按钮样式
refactor: 重构useAIGraph逻辑
test: 添加AI组件单元测试
```

---

## 📄 许可证

内部项目，未开源。

---

## 💬 联系方式

**技术负责人**: Claude (AI Implementation Engineer)  
**项目路径**: `221b-explore/221b-web`  
**后端仓库**: `221b-explore/221b-go`  
**AI-Agent**: `221b-explore/221b-ai-agent` (待开发)

---

*最后更新: 2024-11-22*
