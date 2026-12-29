<p align="center">
  <img src="src-tauri/icons/icon.png" width="104" alt="LyraPlot 图标">
</p>

<h1 align="center">LyraPlot</h1>

<p align="center">
  <b>把文献图表里的数据，重新变成能计算的表格。</b><br>
  给阅读文献、做综述和复现实验的人用的 Windows 桌面图表取数工具：<br>
  打开图表图片 → 三点校准 → 手动取点 → 导出 CSV / Excel。
</p>

<p align="center">
  <img src="https://img.shields.io/badge/版本-0.3.0-2563eb" alt="版本 0.3.0">
  <img src="https://img.shields.io/badge/平台-Windows%2010%20%2F%2011%20x64-0078D4" alt="Windows 10 / 11 x64">
  <img src="https://img.shields.io/badge/便携版-单文件%20exe-059669" alt="便携版单文件 exe">
</p>

<p align="center">
  <a href="#功能一览">功能一览</a> ·
  <a href="#下载与运行">下载与运行</a> ·
  <a href="#从源码构建">从源码构建</a>
</p>

```text
论文里的图表截图 ──▶ 三点校准 ──▶ 一键拉直 ──▶ 手动取点 ──▶ 数据表 ──▶ CSV / Excel
```

---

## 功能一览

- **图片导入**：打开图片对话框、拖入窗口、`Ctrl + V` 粘贴剪贴板里的截图或图片、启动命令行携带图片路径。
- **自动直角拉直**：自动识别三个校准点里的直角顶点，把另外两个点贴齐它的水平 / 垂直线，不依赖点击顺序，重复点击无副作用，可单步撤销。
- **三种坐标类型**：线性、Y 半对数、双对数；使用最小二乘仿射拟合，真实坐标全为 0 或共线时不会误判为已校准。
- **取点与画布操作**：取点模式点击取点；滚轮以光标为中心缩放，空格 + 拖动 / 中键拖动平移，十字准星。
- **多选与批量删除**：在画布空白处按住左键拖拽可框选多个数据点（按住 Shift 框选会累加到已选）；取点时按住 Shift 点击数据点可加选；右侧数据表里按住 Ctrl 点击行可逐个加选或取消选中；选中后按 Delete 或点工具栏删除按钮可一次删除。
- **像素放大镜**：取点 / 误差棒 / 校准时可开启，放大光标附近并显示精确像素坐标和换算后的数据坐标。
- **误差棒**：手动标上下端，支持 SE（标准误）/ SD（标准差）切换。
- **数据表与导出**：右侧通高栏上方是校准矩阵、下方是常驻数据表，校准状态显示在数据表底部；导出 CSV（UTF-8 BOM、CRLF 换行）与 Excel `.xlsx`（Excel 库按需加载）。
- **工程文件**：`.pdproj`（tar 包，格式版本 3，内含原图、文档和设置）；保存时先写临时文件再改名替换，打开时校验版本并提示损坏或忽略的数据。
- **快捷键与帮助**：按默认 `?` 打开分区帮助（快速上手 / 三点校准 / 取点与导出 / 坐标类型 / 快捷键）；快捷键可修改并自动保存，支持恢复默认。
- **未保存保护**：标题栏用 `●` 显示未保存修改；关闭窗口时若未保存，弹出「保存 / 不保存 / 取消」确认框。
- **绿色便携**：单个 exe 直接运行，不用安装。

### 整体界面预览

<p align="center">
  <img src="docs/images/pick-and-export.png" alt="LyraPlot 取点与导出界面" width="100%">
</p>

### 三点校准：拉直前 / 拉直后

<p align="center">
  <img src="docs/images/help-calib-diagram.svg" alt="一键拉直前后对比示意" width="100%">
</p>

### 三点校准操作演示

<p align="center">
  <img src="docs/images/calib-demo.webp" alt="三点校准操作演示" width="100%">
</p>

### 误差棒与 SE / SD

<p align="center">
  <img src="docs/images/error-bars-demo.webp" alt="误差棒与 SE / SD 切换演示" width="100%">
</p>

### 三种坐标类型

<table align="center">
  <tr>
    <td align="center" width="33%"><img src="docs/images/help-plot-linear.svg" alt="线性刻度示意" width="100%"><br><sub>线性</sub></td>
    <td align="center" width="33%"><img src="docs/images/help-plot-semilog.svg" alt="Y 半对数刻度示意" width="100%"><br><sub>Y 半对数</sub></td>
    <td align="center" width="33%"><img src="docs/images/help-plot-loglog.svg" alt="双对数刻度示意" width="100%"><br><sub>双对数</sub></td>
  </tr>
</table>

---

## 下载与运行

- 当前版本：**0.3.0**（Windows 10 / 11 x64）
- 在仓库的 Releases 页面下载 `LyraPlot_0.3.0_x64.exe`
- SHA-256：`8588092AD1F0ADB7FAAB3261A1D216023764DC5F0C9A718A59540956240E3F97`
- 双击即可运行
- 未做代码签名，首次运行时 Windows 可能提示“未知发布者”（SmartScreen）

也可以按下面的「从源码构建」自行生成单文件 exe。

---

## 从源码构建

安装 Node.js 20+ 与 Rust（`stable-x86_64-pc-windows-msvc`，含 MSVC C++ 生成工具）；Windows 11 自带 WebView2，精简版系统缺失时安装 Evergreen WebView2 运行时。

调试版用 `npx tauri build --debug --no-bundle`（裸 `cargo build` 会连 `localhost:5183` 导致页面不挂载）；若卡巴斯基误删 Cargo 临时构建脚本 `build_script_build.exe`，把 `src-tauri\target` 加入排除目录后重试即可。

---

## 许可证

本项目采用 [MIT License](LICENSE) 开源。
