# 鼎创财富中心 · 杭州余杭

本地可交互场景，地址为浙江省杭州市余杭区仓前街道良睦路 1166 号。打开交付的 Dingchuang.html 即可离线浏览。HTML 内置程序、数据与天空纹理。页面上「资料」中的来源链接仅在点击时联网。

## GitHub Pages 发布

Pages 的发布源为 `main` 分支下的 `/docs` 目录。目录中仅保留 `index.html` 与 `.nojekyll`。在仓库根目录安装依赖后运行 `npm run build:pages`，将生成的 `docs/index.html` 与对应的源码一起提交。发布后，浏览器可以读取网页里的全部代码、纹理与场景数据。

## 看北侧会议中心

按 6 或选择「会议中心」，再选右上角「阴天」。H 隐藏和恢复界面。建议用 4∶3 窗口对照 B1 幢 12 楼拍摄的照片，原机位与镜头畸变未测量。

| 按键 | 视角 |
| --- | --- |
| 1 | 从东南角俯瞰园区 |
| 2 | 从良睦路路口看玻璃立面 |
| 3 | 中央庭院和镜面水池 |
| 4 | 闲林港河岸和西侧连廊 |
| 5 | 周边城区和路网 |
| 6 | B1 幢 12 楼北望会议中心 |

拖动旋转，滚轮缩放，右键拖动平移。空格或「环绕飞行」启动和停止环绕。右上角地图按钮显示位置标注，资料面板可以切换画质、进入全屏和保存无界面画面。自由相机允许穿过几何体，按数字键可恢复预设视角。

## 源码和构建

在源码目录运行以下命令。测试版本为 Node 22.22.3、Bun 1.3.11、Three.js 0.187.0。首次构建需要安装依赖。index.html 是打包模板，入口为 src/main.js。

```sh
npm ci
bun build.mjs
```

构建产物写入上一级目录的 Dingchuang.html。Chrome 实测可使用本地文件路径直接打开。团队开发也可以在上一级目录运行以下命令，然后访问对应本机页面。

```sh
python3 -m http.server 7816 --bind 127.0.0.1
# http://127.0.0.1:7816/Dingchuang.html?view=5&light=cloud
```

| 模块 | 用途 |
| --- | --- |
| src/towers.js、garden.js、life.js | 外轮廓分层、幕墙、挑空、连廊、庭院、水池和行人 |
| src/conference.js、parking.js、north.js | 会议中心放射屋面、收分外墙、拱形入口、停车场和背景建筑 |
| src/terrain.js、context.js、roads.js | 地形、水系、建筑、道路标线、信号与循环车流 |
| src/trees.js、river.js | 植被实例、叶面透光与风动、河面反射折射近似和波纹 |
| src/main.js、optics.js | WebGPU、阴影、环境探针、天空、环境遮蔽、辉光、色调和镜头 |
| assets/site.json、dem.json | 已转换的本地米制矢量和地形数据 |

## 数据与精度

- [森裕项目案例](https://cenyus.com/case/331) 和 [房天下小区资料](https://www.fang.com/xiaoqu/hz-2010185354/) 用于核对地址、楼层、蓝色玻璃、空中花园、庭院及河道。园区外轮廓尺寸另参照本地鼎创外壳模型，交付未包含原始 GLB 或室内数据。
- 基准点取地块近似中心 WGS84 经度 120.002927、纬度 30.284688。Y 向上，+Z 方位角约 160.2°，+X 约 70.2°。园区位置结合 [公开地图](https://www.openstreetmap.org/#map=18/30.284688/120.002927) 和 [Esri World Imagery](https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer) 目视核对。包内未包含卫星影像。
- 详细范围约 2.4 × 2.4 公里。© OpenStreetMap contributors，矢量经 [OpenFreeMap](https://openfreemap.org/) 和 [OpenMapTiles](https://openmaptiles.org/) 取得。assets/site.json 为裁剪、合并、坐标变换后的衍生数据库，依 [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/) 提供，另见 [OSM 署名及许可](https://www.openstreetmap.org/copyright)。数据源版本 20261122_124456_pt，缩放级别 14，瓦片 x 为 13652、13653，y 为 6744、6745。
- [Terrain Tiles](https://registry.opendata.aws/terrain-tiles/) 于 2026 年 12 月 14 日从 AWS Open Data 取得。Mapzen 及贡献者，SRTM 地形数据来自 NASA、NGA、USGS。[地形署名说明](https://github.com/tilezen/joerd/blob/master/docs/attribution.md)。Terrarium 第 11 级 4 张瓦片，x 为 1706、1707，y 为 842、843。双线性重采样为 251 × 251 点，间距 64 米，覆盖约 16 × 16 公里。以园区中心为相对零点，400 米内的道路基准面做了平整，河岸单独下切。远山能见度受雾影响。
- B1 幢 12 楼现场照片用于确定会议中心屋盖、入口和停车场位置。模型直径约 86 米，最高点约 22 米，取景高度约 52 米。前者依据轮廓，后两者参考画面反推。未测绘的背面、投影对齐、停车位与车色均有偏差。用户照片只在单独交付的对照图中使用，HTML 和源码不含照片。
- 程序化渲染的普通街区使用 721 个地图轮廓，其中 592 个按用途、占地和楼层估算高度。北侧部分地图轮廓以照片推测的建筑组替换，远景另有补绘。主路截面、树种和树位、桥梁、信号灯、车流、行人及商铺均为视觉模拟。光照是预设，未接入当前天气或道路数据。可用于浏览和讨论，不适用于测量、导航或工程决策。

## 实时渲染与开关

浏览器优先使用 WebGPU。高清 WebGPU 使用四重多采样和 4096 阴影图。流畅模式和 WebGL 2 回退保留三维光场、庭院平面反射和水体光学，省去屏幕追踪、GTAO、体积光束和镜头特效。画质按钮在右上角的资料面板。面板还提供「池底焦散」「夕阳逆光」两个补充视角。按 R 切换高清屏幕反射，G 切换体积间接光与基础半球光，操作不会改变相机位置。

- 深度优先采用反向 Z 和浮点深度，兼容路径不具备反向深度时，高空会动态抬升近裁剪面。修剪了街区重合立面、重复道路和交界处几何。远景细小窗框、道路标线和树叶仍可能产生亚像素闪动。
- 光场在静态场景中预计算。67,240 个简化三角形参与烘焙，建筑参与遮挡和漫反射。49 × 17 × 73 网格共 60,809 个探针，每个发射 160 条初始光线，最多两次漫反射反弹。晴日、暮色和阴天共享射线路径，每种光照保存独立的 RGB 一阶球谐系数。采样间距在核心区水平 4.5 米、近地垂直 3 米，外圈逐渐变稀。运行时按表面位置和法线从一张三维纹理采样，默认与基础半球光混合权重 0.72，照明范围边缘平滑过渡。动态车辆、行人和植被没有烘进光场。太阳直射和缓存阴影单独处理。
- 高画质 WebGPU 的玻璃幕墙、街区玻璃、车辆、铺装和水面共用按材质筛选的 SSR。使用同一份线性视距、法线、深度和材质掩码，以半分辨率最多步进 24 次，候选交点经 5 次二分细化，再按法线、深度和材质加权还原。幕墙保留窗内光和玻璃底色，已去掉固定建筑环境贴图。屏幕外或被遮挡的物体没有可用像素，未命中的方向只保留天空或材质响应。庭院水面还使用镜像相机，补足近处的屏外倒影。墙面反射无法完整包含相机背后的建筑。
- 中央水池的光学深度假定为 0.56 米，折射率 1.333。水面以法线波模拟，折射光线与有界池底、池壁求交，按实际穿过的模拟水层厚度计算分色吸收和单次散射近似。阳光折射足迹的面积变化决定动态焦散。近处平面反射随视角更新，固定视角时降低更新频率，远景 75–120 米渐退。水面不模拟可潜入的水下环境。
- GTAO 在半分辨率计算，按切平面距离、深度差和法线做 3 × 3 联合滤波并恢复到全分辨率，只影响间接光。默认关闭额外胶片噪点。体积光束以宽高各 1/4 的分辨率沿视线采样太阳阴影 28 次，阴天关闭。泛光在 HDR 空间提取，太阳光晕用 9 个深度采样检查遮挡。最后统一做高光压缩和色彩变换。
- 反向深度与 AO 见 src/main.js、ambient.js，SSR 见 ssr.js，镜像相机与焦散见 pool.js，间接光见 volume.js，体积光和镜头响应见 shafts.js、optics.js。

## 烘焙、验证与性能

现成的 assets/volume.js 已内嵌数据，直接运行不需要重新烘焙。调整静态几何、材质反射率或太阳方向时，可按需同步修改 scripts/bake.mjs 和 scripts/bake.cpp，再执行以下命令。重新烘焙需要 Node 22+ 和 C++17 编译器。测试使用 macOS 自带开发工具。

```sh
npm run bake
npm run verify
npm run build
```

当前烘焙几何摘要为 7911e8e58985。验证脚本会检查纹理布局、方向、天气差异和 WebGPU、WebGL 着色器生成。

本机 Chrome 使用 Apple Metal WebGPU，以下是预热后 100–135 帧短测，固定画布分辨率，在起止点等待 GPU 队列完成。数值为端到端帧率。浏览器并发负载、温度、相机运动和首次编译都会影响体验。

| 机位 | 1440 × 900 | 1920 × 1080 |
| --- | ---: | ---: |
| 中央庭院 | 51.6 FPS | 46.5 FPS |
| 池底焦散 | 48.8 FPS | 44.3 FPS |
| 环绕飞行 | 56.0 FPS | 48.7 FPS |
| 周边城区 | 52.0 FPS | 51.6 FPS |
| 夕阳逆光 | 60.0 FPS | 54.9 FPS |

高清默认像素上限为 280 万，连续四个采样窗口低于 33 FPS 时才降低像素预算。流畅档独立限制为约 127 万像素。资料面板显示实际画布分辨率。可用 dc.report() 查看状态，在正常播放时用 await dc.measure(120) 复测。视频为场景分镜逐帧输出，1920 × 1080、30 帧每秒、32.4 秒，无声。

同机位对照使用 1280 × 800、种子 1166、动画 1 秒。相机与目标从 [684,656,735]、[0,0,0] 同时沿三个轴各移动 0.04 米，垂直 FOV 38°。每像素 RGB 平均绝对差超过 15/255 的数量由 24,294 降至 4,367。庭院 AO 单独输出的行人脚边区域，左上角 (956,639)、宽 161 高 145，相邻行的平均绝对灰度差从 2.92 降至 1.31。两个指标同时受边缘、覆盖率和反射等影响，仅用于这组画面的相对比较。

## 复现入口

| 参数 | 效果 |
| --- | --- |
| ?view=2 | 中央庭院，按 R 比较反射 |
| ?focus=pool | 晴日近看焦散、折射和池底 |
| ?focus=sunset | 暮色逆光 |
| ?view=5&light=cloud&clean&freeze | B1 幢北向机位 |
| ?view=3&light=dusk | 暮色河岸 |
| ?q=low&webgl&seed=827 | WebGL 2 流畅档及另一组植被 |
| ?layer=terrain&view=4&freeze | 地面、水系和道路 |
| ?flat&freeze | 关闭阴影和后处理 |
| ?debug=ao&view=2 | 查看 AO |
| ?debug=ssr&view=2 | 查看 SSR 贡献，增强两倍 |
| ?debug=confidence&view=2 | 反射混合权重 |
| ?debug=rays&light=dusk&view=1 | 体积光束，增强六倍 |
| ?debug=glow&light=dusk | 泛光 |
| ?debug=flare&focus=sunset | 太阳镜头光晕 |
| ?poolDebug=focus&focus=pool | 焦散聚光系数 |
| ?poolDebug=bed&focus=pool | 折射的池底颜色 |
| ?poolDebug=mirror&focus=pool | 镜像相机与水面反射 |
| ?nossr&nogi&noao&norays&noglow&noflare | 可分别移除对应开关来逐项启用 |
| ?fixed | 停用低帧自动下调，仍保留画质档的初始上限 |
| ?forward | 诊断传统深度路径，体积光束停用 |

## 许可与致谢

- Three.js 使用 MIT 许可，见 LICENSE-three。
- 参考本地 tokyo-platform 的体积间接光、日光方向匹配、水面反射追踪、体积光束、电影感高光曲线、材质风化和叶片光学，按场景尺度改写。版权归 norio，MIT 许可见 LICENSE-tokyo-platform。未引入参考项目的车站资产或时间转换逻辑。
- 两张天空由 [Poly Haven](https://polyhaven.com/license) 的 [Kloofendal 48d Partly Cloudy](https://polyhaven.com/a/kloofendal_48d_partly_cloudy_puresky) 及 [Qwantani Sunrise](https://polyhaven.com/a/qwantani_sunrise_puresky) HDR 全景转换，作者 Greg Zaal、Jarod Guest，CC0。为保持离线文件轻量，使用映射后的 JPEG 天空与独立太阳高光。
