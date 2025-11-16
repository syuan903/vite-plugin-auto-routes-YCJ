import resolve from '@rollup/plugin-node-resolve'
import commonjs from '@rollup/plugin-commonjs'
import json from '@rollup/plugin-json'
import terser from '@rollup/plugin-terser'

export default {
  input: 'src/index.js',
  
  // 打包成两种格式
  output: [
    {
      file: 'dist/index.cjs',
      format: 'cjs',        // CommonJS 格式
      exports: 'default',   // 默认导出
      sourcemap: true
    },
    {
      file: 'dist/index.mjs',
      format: 'esm',        // ES Module 格式
      sourcemap: true
    }
  ],
  
  // 排除依赖（不打包进插件）
  external: [
    'vite',
    'vue-router',
    'fs',
    'path'
  ],
  
  plugins: [
    resolve(),     // 解析 node_modules
    commonjs(),    // 转换 CommonJS 模块
    json(),        // 支持 JSON 导入
    terser()       // 压缩代码
  ]
}
