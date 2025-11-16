const VIRTUAL_MODULE_ID = 'virtual:auto-routes'
const RESOLVED_VIRTUAL_MODULE_ID = '\0' + VIRTUAL_MODULE_ID

export default function VitePluginAutoRoutes(options = {}) {
  const { pagesDir = 'src/views' } = options
  let config

  return {
    name: 'vite-plugin-auto-routes',

    configResolved(resolvedConfig) {
      config = resolvedConfig
    },

    resolveId(id) {
      if (id === VIRTUAL_MODULE_ID) {
        return RESOLVED_VIRTUAL_MODULE_ID
      }
    },

    load(id) {
      if (id === RESOLVED_VIRTUAL_MODULE_ID) {
        // 生成包含 import.meta.glob 的代码
        // 将所有工具函数内联,避免用户项目找不到路径
        const globPattern = `/${pagesDir}/**/[!_]*.vue`
        const metaGlobPattern = `/${pagesDir}/**/[!_]*.meta.{js,ts}`
        
        const code = `
// ============ 内联工具函数 ============
function endWithIndex(filePath) {
  const fileName = filePath.split('/').pop().replace(/\\.vue$/, '')
  return fileName.includes('index')
}

function pathToRoute(filePath, pagesDir) {
  let path = filePath
    .replace(new RegExp(\`^.*\${pagesDir.replace(/\\//g, '\\\\/')}\`), '')
    .replace(/\\.vue$/, '')

  path = path.replace(/\\/index(?=\\[)/g, '')
  path = path.replace(/^index(?=\\[)/g, '')
  path = path.replace(/\\/index$/g, '')
  path = path.replace(/^index$/g, '')

  path = path.replace(/\\[\\[\\.\\.\\.(\w+)\\]\\]/g, '/:$1?(.*)')
  path = path.replace(/\\[\\.\\.\\.(\w+)\\]/g, '/:$1(.*)')
  path = path.replace(/\\[\\[(\\w+)\\]\\]/g, '/:$1?')
  path = path.replace(/\\[(\\w+)\\]/g, '/:$1')

  if (!path || path === '/') return '/'
  return path.startsWith('/') ? path : '/' + path
}

function isChilrenRoute(filePath1, filePath2) {
  const str2 = filePath2.slice(0, filePath2.lastIndexOf('/'))
  return filePath1 === str2
}

function RouterPathTometaPath(path) {
  const basePath = path.replace('../views', '')
    .replace(/\[\[\.\.\.(\w+)\]\]/g, '')
    .replace(/\[\.\.\.(\w+)\]/g, '')
    .replace(/\[\[(\w+)\]\]/g, '')
    .replace(/\[(\w+)\]/g, '')
    .replace(/\.vue$/, '').toLowerCase()
  
  // 返回两个可能的 meta 文件路径
  return [basePath + '.meta.js', basePath + '.meta.ts']
}

function generateRoutesByRouteObj(route) {
  const routes = {}
  const name = route.filePath.split('/').filter(item => !item.startsWith(':')).join('').toLowerCase()
  let path = route.filePath.split('/').map(item =>
    item.startsWith(':') ? item : item.toLowerCase()).join('/')
  
  if (name === 'home') {
    path = path.split('/').filter(item => item !== 'home').join('/') || '/'
  }
  
  routes.path = path
  routes.name = name
  routes.component = route.component
  Object.assign(routes, { ...route.meta })
  
  if (route.children) {
    routes.children = []
    for (const childRoute of route.children) {
      routes.children.push(generateRoutesByRouteObj(childRoute))
    }
  }
  
  return routes
}
// ============ 工具函数结束 ============

// 动态导入所有页面组件(浏览器环境执行)
const modules = import.meta.glob('${globPattern}', { eager: false })
const metaModules = import.meta.glob('${metaGlobPattern}', { eager: true })

const newMetaModules = {}
for (const key in metaModules) {
  const metaPaths = RouterPathTometaPath(key)
  // 尝试匹配 .meta.js 或 .meta.ts
  for (const metaPath of metaPaths) {
    if (key.endsWith(metaPath)) {
      newMetaModules[metaPath] = metaModules[key]
      break
    }
  }
}

// 获取 meta 信息的辅助函数
function getMetaForPath(key) {
  const metaPaths = RouterPathTometaPath(key)
  for (const metaPath of metaPaths) {
    if (newMetaModules[metaPath]) {
      return newMetaModules[metaPath].default || {}
    }
  }
  return {}
}

const maybeParentRoutes = []
// 先找到所有可能有 children 的路由
for (const key in modules) {
  if (endWithIndex(key)) {
    maybeParentRoutes.push({
      filePath: pathToRoute(key, '/${pagesDir}'),
      component: modules[key],
      meta: getMetaForPath(key)
    })
  }
}

const childrenLength = maybeParentRoutes.length

// 再遍历 modules 将可能有 children 的路由的 children 属性补全
for (const key in modules) {
  if (endWithIndex(key)) continue
  const keyPath = pathToRoute(key, '/${pagesDir}')
  let isChild = false
  
  for (const parentRoute of maybeParentRoutes) {
    if (isChilrenRoute(parentRoute.filePath, keyPath)) {
      if (!parentRoute.children) {
        parentRoute.children = []
      }
      const replacePath = parentRoute.filePath + '/'
      parentRoute.children.push({
        filePath: keyPath.replace(replacePath, ''),
        component: modules[key],
        meta: getMetaForPath(key)
      })
      isChild = true
    }
  }
  
  if (!isChild) {
    maybeParentRoutes.push({
      filePath: keyPath,
      component: modules[key],
      meta: getMetaForPath(key)
    })
  }
}

// 处理可能有 children 的路由之间的嵌套关系
for (let i = 0; i < childrenLength; i++) {
  const parentRoute = maybeParentRoutes[i]
  const parentFilePath = parentRoute.filePath.split('/').filter(item => !item.startsWith(':')).join('/')

  for (let j = 0; j < childrenLength; j++) {
    if (i === j) continue
    const potentialChildRoute = maybeParentRoutes[j]
    const potentialChildFilePath = potentialChildRoute.filePath.split('/').filter(item => !item.startsWith(':')).join('/')
    
    if (isChilrenRoute(parentFilePath, potentialChildFilePath)) {
      if (!parentRoute.children) {
        parentRoute.children = []
      }
      parentRoute.children.push({
        ...potentialChildRoute,
        filePath: potentialChildRoute.filePath.replace(parentRoute.filePath + '/', '')
      })
      maybeParentRoutes.splice(j, 1)
      j--
    }
  }
}

// 生成最终路由配置
function generateRoutes(routesArray) {
  const routes = []
  for (const routeInfo of routesArray) {
    routes.push(generateRoutesByRouteObj(routeInfo, []))
  }
  return routes
}

export const routes = generateRoutes(maybeParentRoutes)
`
        return code
      }
    }
  }
}