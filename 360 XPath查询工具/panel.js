console.log("[360XPath] panel.js 调用");
// Global variables.
var enableEl, queryEl, resultsEl, nodeCountEl, nodeCountText;
var port; // 存储端口连接
var useSmartQuery = false; // 当前是否使用智能缩写模式
var originalQuery = '';     // 原始完整 XPath
var smartQuery = '';        // 智能缩写 XPath

// Used by handleMouseMove() to enforce a cooldown period on relocate.
var mostRecentRelocateTimeInMs = 0;

var evaluateQuery = function() {
  console.log("[360XPath] panel.js evaluateQuery 调用");
  if (!port) {
    console.warn("[360XPath] panel.js 端口未连接");
    return;
  }
  
  var request = {
    'command': 'evaluate',
    'query': queryEl ? queryEl.value : '',
    'tabId': chrome.devtools.inspectedWindow.tabId
  };
  console.log("[360XPath] panel.js 发送 evaluate 请求:", request);
  try {
    port.postMessage(request);
    console.log("[360XPath] panel.js evaluate 请求发送成功");
  } catch (e) {
    console.error("[360XPath] panel.js 发送 evaluate 请求失败:", e);
  }
};

var enableconQuery = function(event) {
  console.log("[360XPath] panel.js enableconQuery 调用");
  if (event) {
    // 阻止 <a href="#"> 的默认跳转行为
    event.preventDefault();
  }
  if (!port) {
    console.warn("[360XPath] panel.js 端口未连接");
    return;
  }
  
  var request = {
    'command': 'enablecon',
    'tabId': chrome.devtools.inspectedWindow.tabId
  };
  console.log("[360XPath] panel.js 发送 enablecon 请求:", request);
  try {
    port.postMessage(request);
    console.log("[360XPath] panel.js enablecon 请求发送成功");
  } catch (e) {
    console.error("[360XPath] panel.js 发送 enablecon 请求失败:", e);
  }
};

function init(){
    console.log("[360XPath] panel.js 初始化开始");
    
    // 获取端口连接 - 这里会在面板显示时由 devtools.js 设置
    // 注意：在 init 调用时，端口可能还没有设置
    
    queryEl = document.getElementById('query');
    resultsEl = document.getElementById('results');
    nodeCountEl = document.getElementById('node-count');
    enableEl = document.getElementById('enablecon');

    nodeCountText = document.createTextNode('0');
    if (nodeCountEl) {
        nodeCountEl.appendChild(nodeCountText);
    }
    
    if (queryEl && enableEl) {
        queryEl.addEventListener('keyup', evaluateQuery);
        queryEl.addEventListener('mouseup', evaluateQuery);
        enableEl.addEventListener('click', enableconQuery);
        var toggleBtn = document.getElementById('toggle-btn');
        if (toggleBtn) {
            toggleBtn.addEventListener('click', window.toggleMode);
        }
        console.log("[360XPath] panel.js 事件监听器已绑定");
    } else {
        console.error("[360XPath] panel.js 无法找到必要的元素");
    }
    
    console.log("[360XPath] panel.js 初始化完成");
}

/**
 * 切换原始/智能 XPath 模式
 */
window.toggleMode = function() {
  useSmartQuery = !useSmartQuery;
  var btn = document.getElementById('toggle-btn');
  if (btn) {
    btn.textContent = useSmartQuery ? '原始' : '智能';
    btn.title = useSmartQuery ? '切换到原始 XPath（完整路径）' : '切换到智能 XPath（缩写路径）';
  }
  // 切换后立即更新 textarea 显示
  if (queryEl) {
    queryEl.value = useSmartQuery ? smartQuery : originalQuery;
  }
};
function render( request ){
    console.log("[360XPath] panel.js 渲染数据:", request);
    if( request.command == 'update' ) {
        // 存储两种版本的 XPath
        if (request['query'] !== null) {
          originalQuery = request['query'] || '';
        }
        if (request['smartQuery'] !== null) {
          smartQuery = request['smartQuery'] || '';
        }
        // 根据当前模式显示对应的 XPath
        if (queryEl) {
          queryEl.value = useSmartQuery ? smartQuery : originalQuery;
        }
        if (request['results'] !== null && resultsEl) {
          resultsEl.value = request['results'][0];
          if (nodeCountText) {
            nodeCountText.nodeValue = request['results'][1];
          }
        }
    }
}

function windowHeight() {
    var de = document.documentElement;
    return self.innerHeight||(de && de.clientHeight)||document.body.clientHeight;
}

function doresize(){
    var wh=windowHeight();
    var contentEl = document.getElementById("content");
    var queryEl = document.getElementById("query");
    if (contentEl && queryEl) {
        contentEl.style.height = (wh - queryEl.offsetTop - 10)+"px";
    }
}

window.onresize=function(){
    doresize();
}

window.onload = function(){
    console.log("[360XPath] panel.js 窗口加载完成");
    doresize();
    init();
};

// 添加一个全局函数，让 devtools.js 可以设置端口
window.setPort = function(newPort) {
    console.log("[360XPath] panel.js 设置端口");
    port = newPort;
};