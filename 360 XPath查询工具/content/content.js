var clickedEl = null;

// 防止重复注入叠加监听器：background 在 content script 缺失时会自动重注入本文件，
// 若页面 isolated world 仍在（极少数场景），重复注册会导致 mousedown/onMessage 叠加。
if (!window.__xpathFinderMouseBound) {
  window.__xpathFinderMouseBound = true;
  document.addEventListener("mousedown", function(event){
           clickedEl = event.target;
  }, true);
}

// Extension namespace.
var xh = xh || {};


////////////////////////////////////////////////////////////////////////////////
// Generic helper functions and constants

xh.query_ = "";
xh.smartQuery_ = "";  // 智能缩写版 XPath

xh.bind = function(object, method) {
  return function() {
    return method.apply(object, arguments);
  };
};

xh.elementsShareFamily = function(primaryEl, siblingEl) {
  if (primaryEl.tagName === siblingEl.tagName &&
      (!primaryEl.className || primaryEl.className === siblingEl.className) &&
      (!primaryEl.id || primaryEl.id === siblingEl.id)) {
    return true;
  }
  return false;
};

xh.getElementIndex = function(el) {
  var className = el.className;
  var id = el.id;

  var index = 1;  // XPath is one-indexed
  var sib;
  for (sib = el.previousSibling; sib; sib = sib.previousSibling) {
    if (sib.nodeType === Node.ELEMENT_NODE && xh.elementsShareFamily(el, sib)) {
      index++;
    }
  }
  if (index > 1) {
    return index;
  }
  for (sib = el.nextSibling; sib; sib = sib.nextSibling) {
    if (sib.nodeType === Node.ELEMENT_NODE && xh.elementsShareFamily(el, sib)) {
      return 1;
    }
  }
  return 0;
};

xh.makeQueryForElement = function(el) {
  var query = '';
  for (; el && el.nodeType === Node.ELEMENT_NODE; el = el.parentNode) {
    var component = el.tagName.toLowerCase();
    var index = xh.getElementIndex(el);
    if (el.id) {
      component += '[@id=\'' + el.id + '\']';
    } else if (el.className) {
      component += '[@class=\'' + el.className + '\']';
    }
    if (index >= 1) {
      component += '[' + index + ']';
    }
    // If the last tag is an img, the user probably wants img/@src.
    if (query === '' && el.tagName.toLowerCase() === 'img') {
      component += '/@src';
    }
    query = '/' + component + query;
  }
  return query;
};

/**
 * 生成智能缩写版 XPath
 * 策略：用最少字符唯一标识目标元素
 */
xh.makeSmartQueryForElement = function(el) {
  // 1. 有 id → 最短
  if (el.id) {
    return '//*[@id=\'' + el.id + '\']';
  }

  var tag = el.tagName.toLowerCase();

  // 2. 单独标签名就能唯一标识
  if (document.querySelectorAll(tag).length === 1) {
    return '//' + tag;
  }

  // 3. tag+class 能唯一标识
  if (el.className && typeof el.className === 'string' && el.className.trim()) {
    try {
      var sel = tag + '.' + el.className.trim().split(/\s+/).join('.');
      if (document.querySelectorAll(sel).length === 1) {
        return '//' + tag + '[@class=\'' + el.className + '\']';
      }
    } catch (e) {}
  }

  // 4. 向上找最近的 id 祖先，用 //*[@id='x']//tag 截断
  var current = el.parentNode;
  while (current && current.nodeType === Node.ELEMENT_NODE) {
    if (current.id) {
      return '//*[@id=\'' + current.id + '\']//' + tag;
    }
    current = current.parentNode;
  }

  // 5. 向上找最近的 class 祖先
  current = el.parentNode;
  while (current && current.nodeType === Node.ELEMENT_NODE) {
    if (current.className && typeof current.className === 'string' && current.className.trim()) {
      try {
        var pTag = current.tagName.toLowerCase();
        var pSel = pTag + '.' + current.className.trim().split(/\s+/).join('.');
        if (document.querySelectorAll(pSel).length === 1) {
          return '//' + pTag + '[@class=\'' + current.className + '\']//' + tag;
        }
      } catch (e) {}
    }
    current = current.parentNode;
  }

  // 6. 回退：完整路径（无更短方案）
  return xh.makeQueryForElement(el);
};

xh.highlightNodes = function(nodes) {
  for (var i = 0, l = nodes.length; i < l; i++) {
    nodes[i].className += ' chromexPathFinder';
  }
};

xh.clearHighlights = function() {
  var els = document.getElementsByClassName('chromexPathFinder');
  // Note: getElementsByClassName() returns a live NodeList.
  while (els.length) {
    els[0].className = els[0].className.replace(' chromexPathFinder', '');
  }
};

// Returns [values, nodeCount]. Highlights result nodes, if applicable. Assumes
// no nodes are currently highlighted.
xh.evaluateQuery = function(query) {
  var xpathResult = null;
  var str = '';
  var nodeCount = 0;
  var nodesToHighlight = [];

  try {
    xpathResult = document.evaluate(query, document, null,
                                    XPathResult.ANY_TYPE, null);
  } catch (e) {
    str = '[INVALID XPATH EXPRESSION]';
    nodeCount = 0;
  }

  if (!xpathResult) {
    return [str, nodeCount];
  }

  if (xpathResult.resultType === XPathResult.BOOLEAN_TYPE) {
    str = xpathResult.booleanValue ? '1' : '0';
    nodeCount = 1;
  } else if (xpathResult.resultType === XPathResult.NUMBER_TYPE) {
    str = xpathResult.numberValue.toString();
    nodeCount = 1;
  } else if (xpathResult.resultType === XPathResult.STRING_TYPE) {
    str = xpathResult.stringValue;
    nodeCount = 1;
  } else if (xpathResult.resultType ===
             XPathResult.UNORDERED_NODE_ITERATOR_TYPE) {
    for (var it = xpathResult.iterateNext(); it;
         it = xpathResult.iterateNext()) {
      nodesToHighlight.push(it);
      if (str) {
        str += '\n';
      }
      str += it.textContent;
      nodeCount++;
    }
    if (nodeCount === 0) {
      str = '[NULL]';
    }
  } else {
    // Since we pass XPathResult.ANY_TYPE to document.evaluate(), we should
    // never get back a result type not handled above.
    str = '[INTERNAL ERROR]';
    nodeCount = 0;
  }

  xh.highlightNodes(nodesToHighlight);
  return [str, nodeCount];
};

xh.updateQueryAndBar_ = function(el) {
  xh.clearHighlights();
  xh.query_ = el ? xh.makeQueryForElement(el) : '';
  xh.smartQuery_ = el ? xh.makeSmartQueryForElement(el) : '';
  this.updateBar_(true);
};

xh.updateBar_ = function(update_query) {
  var results = xh.query_ ? xh.evaluateQuery(xh.query_) : ['', 0];
  var request = {
    'command': 'update',
    'query': update_query ? xh.query_ : null,
    'smartQuery': update_query ? xh.smartQuery_ : null,
    'results': results
  };
  console.log("[360XPath] content.js 发送消息到 background:", request);
  chrome.runtime.sendMessage(request, function(response) {
    if (chrome.runtime.lastError) {
      console.error("[360XPath] 发送消息到 background 出错:", chrome.runtime.lastError.message);
    }
  });
};

if (!window.__xpathFinderMessageBound) {
  window.__xpathFinderMessageBound = true;
  chrome.runtime.onMessage.addListener(function(request, sender, sendResponse) {
      console.log("[360XPath] content.js 收到消息:", request);
      switch ( request.command ) {
          case 'evaluate':
              xh.query_ = request['query'];
              xh.clearHighlights();
              xh.updateBar_(false);
              break;
          case 'getXPath':
              console.log("[360XPath] getXPath 命令，目标元素:", clickedEl);
              xh.updateQueryAndBar_(clickedEl);
              break;
          case 'clearHighlights':
              // 清除高亮显示
              xh.clearHighlights();
              console.log("[360XPath] 已清除页面高亮显示");
              break;
      }
      // 同步应答并返回 false，避免 return true 却无应答导致发送方报 "message port closed"
      sendResponse({ status: 'ok' });
      return false;
  });
}