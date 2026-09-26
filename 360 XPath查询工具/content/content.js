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

// 页面高亮用的 class 名，与 content/style.css 里的选择器保持一致
var HIGHLIGHT_CLASS = 'chromexPathFinder';


////////////////////////////////////////////////////////////////////////////////
// 通用辅助函数与常量

xh.query_ = "";  // 当前生效的 XPath 表达式（求值、生成缩写均以它为准）

xh.bind = function(object, method) {
  return function() {
    return method.apply(object, arguments);
  };
};

/**
 * 读取元素上的 class 列表，已剔除本扩展自己加的高亮 class。
 *
 * 两个必须注意的点：
 * 1. 走 getAttribute('class') 而不是 className 属性 —— SVG 元素的 className 是
 *    SVGAnimatedString 对象而不是字符串，直接拼接会得到 "[object Object]"，
 *    生成的 `[@class='[object Object]']` 永远匹配不到任何节点。
 * 2. 必须剔除高亮 class。生成表达式时目标元素往往还处于高亮状态（evaluateQuery
 *    刚给它加上的），不过滤就会把 .chromexPathFinder 写进表达式，
 *    表现为点一次「智能 / 原始」后路径框里多出一段 chromexPathFinder，
 *    高亮一撤表达式就再也匹配不到任何节点。
 * @param {Element} el 目标元素
 * @returns {Array<string>} class 名数组（已剔除高亮 class）
 */
xh.getClassList = function(el) {
  var raw = el.getAttribute ? el.getAttribute('class') : '';
  if (!raw) {
    return [];
  }
  var all = raw.trim().split(/\s+/);
  var result = [];
  for (var i = 0; i < all.length; i++) {
    if (all[i] && all[i] !== HIGHLIGHT_CLASS) {
      result.push(all[i]);
    }
  }
  return result;
};

/**
 * 取元素规范化后的 class 字符串，供"比较"和"写进表达式"两处共用。
 * 规范化规则是过滤掉高亮 class 后用单个空格连接，保证：
 * 判断两个元素是否同族、拼进 [@class='...'] 的文本、拿去 querySelectorAll 探测的文本，
 * 三者始终是同一份结果，不会各算各的。
 * @param {Element} el 目标元素
 * @returns {string} 规范化 class 字符串，无 class 时返回空串
 */
xh.getClassString = function(el) {
  return xh.getClassList(el).join(' ');
};

/**
 * 把字符串安全地包成 XPath 字面量。
 * @param {string} value 待包裹的字符串
 * @returns {string} XPath 表达式片段
 */
xh.literal_ = function(value) {
  if (value.indexOf("'") === -1) {
    return "'" + value + "'";
  }
  if (value.indexOf('"') === -1) {
    return '"' + value + '"';
  }
  // 两边引号都出现，只能逐段用 concat 拼
  var pieces = value.split("'");
  var parts = [];
  for (var i = 0; i < pieces.length; i++) {
    if (i > 0) {
      parts.push('"\'"');
    }
    parts.push("'" + pieces[i] + "'");
  }
  return 'concat(' + parts.join(', ') + ')';
};

/**
 * 拼出"元素带某个 class 名"的 XPath 谓词。
 *
 * 这里不能用 `[@class='a b']`。XPath 的字符串相等是**全等**比对，
 * 而扩展自己会给命中节点加一个高亮 class，全等比对会立刻失配：
 * 表达式刚生成时能定位到元素，元素一被高亮就再也定位不到了，
 * 表现为点一次「智能 / 原始」后按钮像是失灵、结果框冒出 [NULL]。
 * contains(concat(' ', normalize-space(@class), ' '), ' a ') 才是"按 class 名匹配"，
 * 多余的 class 不影响结果，与 CSS 的 `.a` 语义一致。
 * 元素有多个 class 时用 and 串起来，每个都要命中。
 * @param {Element} el 目标元素
 * @returns {string} 形如 "[contains(concat(' ', normalize-space(@class), ' '), ' a ')]" 的谓词，无 class 时返回空串
 */
xh.classPredicate_ = function(el) {
  var classes = xh.getClassList(el);
  if (classes.length === 0) {
    return '';
  }
  var conditions = [];
  for (var i = 0; i < classes.length; i++) {
    conditions.push("contains(concat(' ', normalize-space(@class), ' '), ' " + classes[i] + " ')");
  }
  return '[' + conditions.join(' and ') + ']';
};

/**
 * 数一条 XPath 在当前文档里命中多少个节点，用于智能缩小时的唯一性校验。
 * 表达式非法时返回 -1，语义是"不唯一"，从而不会返回一条不可用的表达式。
 * @param {string} query XPath 表达式
 * @returns {number} 命中节点数，-1 表示表达式非法
 */
xh.countMatches_ = function(query) {
  try {
    var result = document.evaluate(query, document, null,
                                    XPathResult.ORDERED_NODE_SNAPSHOT_TYPE, null);
    return result.snapshotLength;
  } catch (e) {
    return -1;
  }
};

xh.elementsShareFamily = function(primaryEl, siblingEl) {
  if (primaryEl.tagName === siblingEl.tagName &&
      xh.getClassString(primaryEl) === xh.getClassString(siblingEl) &&
      (!primaryEl.id || primaryEl.id === siblingEl.id)) {
    return true;
  }
  return false;
};

xh.getElementIndex = function(el) {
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
      component += '[@id=' + xh.literal_(el.id) + ']';
    } else {
      component += xh.classPredicate_(el);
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
    return '//*[@id=' + xh.literal_(el.id) + ']';
  }

  var tag = el.tagName.toLowerCase();

  // 2. 单独标签名就能唯一标识
  if (document.querySelectorAll(tag).length === 1) {
    return '//' + tag;
  }

  // 3. tag+class 能唯一标识
  var classes = xh.getClassList(el);
  if (classes.length) {
    var sel = tag + '.' + classes.join('.');
    if (document.querySelectorAll(sel).length === 1) {
      return '//' + tag + xh.classPredicate_(el);
    }
  }

  // 4. 向上找最近的 id 祖先，用 //*[@id='x']//tag 截断。
  //    必须校验最终表达式的唯一性：id 只保证祖先唯一，"//*[@id='x']//tag"
  //    仍可能命中多个同名后代，此时不返回，继续向上找更近的锚点。
  var current = el.parentNode;
  while (current && current.nodeType === Node.ELEMENT_NODE) {
    if (current.id) {
      var byId = '//*[@id=' + xh.literal_(current.id) + ']//' + tag;
      if (xh.countMatches_(byId) === 1) {
        return byId;
      }
    }
    current = current.parentNode;
  }

  // 5. 向上找最近的 class 祖先。同样校验最终表达式，
  //    "//ul[..]//li" 会命中 ul 下所有 li，只看 ul 唯一是不够的。
  current = el.parentNode;
  while (current && current.nodeType === Node.ELEMENT_NODE) {
    if (xh.getClassList(current).length) {
      var candidate = '//' + current.tagName.toLowerCase() +
                      xh.classPredicate_(current) + '//' + tag;
      if (xh.countMatches_(candidate) === 1) {
        return candidate;
      }
    }
    current = current.parentNode;
  }

  // 6. 回退：完整路径（无更短方案）
  return xh.makeQueryForElement(el);
};

/**
 * 给命中节点加上高亮 class。
 * 两个必须注意的点：
 * 1. 只能给元素节点加。XPath 求值可能返回属性节点（img/@src）或文本节点（text()），
 *    它们没有 classList，直接 add 会抛异常。
 * 2. 必须用 classList.add 而不是 `className += ' ...'`：
 *    SVG 元素的 className 是只读的 SVGAnimatedString，赋值会被静默忽略，
 *    结果就是 SVG 元素永远高亮不上。
 * @param {NodeList|Array} nodes 命中的节点集合
 */
xh.highlightNodes = function(nodes) {
  for (var i = 0, l = nodes.length; i < l; i++) {
    if (nodes[i].nodeType === Node.ELEMENT_NODE) {
      nodes[i].classList.add(HIGHLIGHT_CLASS);
    }
  }
};

/**
 * 清掉页面上所有高亮。
 * 两处都改了：一是先把集合拷成静态数组再逐个移除，不再依赖 live NodeList
 * （静态集合下 `while (els.length)` 永远退不出去）；二是用 classList.remove
 * 而不是 `className.replace(' chromexPathFinder', '')` —— 字符串 replace 只能删掉
 * 第一处，且高亮 class 是元素唯一 class 时前面没有空格，一处都删不掉。
 */
xh.clearHighlights = function() {
  var list = Array.prototype.slice.call(document.getElementsByClassName(HIGHLIGHT_CLASS));
  for (var i = 0; i < list.length; i++) {
    list[i].classList.remove(HIGHLIGHT_CLASS);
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

/**
 * 把 XPath 表达式解析成唯一的元素节点。
 * @param {string} query XPath 表达式
 * @returns {Element|null} 命中的元素节点；表达式非法、或命中的是属性/文本等非元素节点时返回 null
 */
xh.resolveNode_ = function(query) {
  try {
    var result = document.evaluate(query, document, null,
                                    XPathResult.FIRST_ORDERED_NODE_TYPE, null);
    return result.singleNodeValue;
  } catch (e) {
    return null;
  }
};

/**
 * 模式按钮的现算入口：把路径框当前的表达式解析成元素节点，
 * 再按目标模式重新生成表达式（智能缩写 / 完整路径）覆盖回路径框。
 * 解析不出元素节点时保持路径框原样，只刷新结果框（显示非法表达式提示）。
 * @param {string} query 路径框当前的表达式
 * @param {string} mode 'smart' 生成智能缩写，'original' 生成完整路径
 */
xh.transformQuery_ = function(query, mode) {
  var node = xh.resolveNode_(query);
  if (!node || node.nodeType !== Node.ELEMENT_NODE) {
    console.log('[360XPath] 表达式无法定位到元素节点，保持路径框原样:', query);
    xh.query_ = query;
    xh.report_(null);
    return;
  }
  xh.report_(mode === 'smart' ? xh.makeSmartQueryForElement(node)
                              : xh.makeQueryForElement(node));
};

/**
 * 唯一的回传出口：按当前表达式求值，再把结果（必要时连同新表达式）发回面板。
 * @param {string|null} displayQuery 非 null 时表示覆盖面板路径框的内容；
 *        为 null 时只回传结果，不动路径框
 */
xh.report_ = function(displayQuery) {
  // displayQuery 非 null 同时意味着"切换当前生效的表达式"
  if (displayQuery !== null) {
    xh.query_ = displayQuery;
  }
  // 每次回传都对应一次全新求值，先清掉上一次的高亮，避免同一节点被反复叠加高亮类
  xh.clearHighlights();
  var results = xh.query_ ? xh.evaluateQuery(xh.query_) : ['', 0];
  var request = {
    'command': 'update',
    'query': displayQuery,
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
              // 用户编辑了路径框：只更新当前表达式并回传结果，不覆盖路径框
              xh.query_ = request['query'];
              xh.report_(null);
              break;
          case 'transform':
              // 模式按钮：对路径框当前表达式现算，结果覆盖回路径框
              xh.transformQuery_(request['query'], request['mode']);
              break;
          case 'getXPath':
              // 右键 Get xPath：算出命中元素的完整路径并覆盖路径框；
              // 未捕获到元素时传 null，保留用户原有的表达式不被清空
              console.log("[360XPath] getXPath 命令，目标元素:", clickedEl);
              xh.report_(clickedEl ? xh.makeQueryForElement(clickedEl) : null);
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