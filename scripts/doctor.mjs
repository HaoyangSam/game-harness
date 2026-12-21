import { detectEngines, formatEngineStatus } from '../lib/engines.mjs'

const detection = detectEngines()
console.log('Game Harness 环境探测')
console.log(formatEngineStatus(detection))
console.log('')
console.log(detection.unity.selected ? 'Unity 已就绪，可进入 V0.2 批处理闭环。' : 'Unity 未就绪：请安装 Unity Hub + Unity LTS（Windows Build Support / Mono）。')
