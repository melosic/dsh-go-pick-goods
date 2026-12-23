import test from 'node:test'
import assert from 'node:assert/strict'
import { apply } from '../lib/index.js'

function load(evalDate) {
  const panels = {}
  let registered = null
  const RealDate = Date
  if (evalDate) {
    class FakeDate extends RealDate {
      constructor(...args) {
        super(...(args.length === 0 ? [evalDate + 'T12:00:00+08:00'] : args))
      }
      static now() { return new FakeDate().getTime() }
    }
    globalThis.Date = FakeDate
  }
  apply({
    inject(deps, fn) {
      if (deps[0] === 'skills') {
        fn({ skills: { register(skill) { registered = skill } }, logger: console })
      } else {
        fn({ dshGo: { panel(name, api) { panels[name] = api } } })
      }
    },
  })
  const views = Object.fromEntries(Object.entries(panels).map(([name, api]) => [name, api.view()]))
  if (evalDate) globalThis.Date = RealDate
  return { panels, registered, views }
}

function walk(node, onAction) {
  if (!node || typeof node !== 'object') return
  if (node.type === 'actions') for (const item of node.items) onAction(item.action)
  if (typeof node.action === 'string') onAction(node.action)
  for (const child of node.children ?? []) walk(child, onAction)
}

test('插件注册技能和三个面板', () => {
  const { panels, registered } = load()
  assert.equal(registered?.name, 'pick-goods')
  assert.ok(registered.content.length > 1000)
  assert.deepEqual(Object.keys(panels).sort(), ['book', 'entry', 'std'])
})

test('所有面板视图可渲染且不超过 32KiB', () => {
  const { views } = load()
  for (const [name, view] of Object.entries(views)) {
    const json = JSON.stringify(view)
    assert.ok(json.length > 0, name + ' 视图为空')
    assert.ok(json.length < 32768, name + ' 视图超过 32KiB: ' + json.length)
  }
})

test('每个按钮都有处理器，处理器返回值合法', () => {
  const { panels, views } = load()
  const handlers = panels.std.actions
  const used = new Set()
  for (const view of Object.values(views)) {
    walk(view, (action) => used.add(action))
  }
  for (const action of used) {
    assert.equal(typeof handlers[action], 'function', '缺少处理器: ' + action)
  }
  for (const action of used) {
    const out = handlers[action]()
    assert.ok(out && typeof out === 'object', action + ' 没有返回对象')
    if (typeof out.insert === 'string') {
      assert.ok(out.insert.length <= 2000, action + ' insert 超过 2000 字')
    }
  }
})

test('食品标准状态按日期切换', () => {
  const row = (views, name) =>
    views.std.children.find((c) => c.type === 'table').rows.find((r) => r[0] === name)

  const nov30 = load('2026-11-30').views
  assert.equal(row(nov30, '酿造酱油')[1], 'GB/T 18186-2000')
  assert.match(row(nov30, '委托生产 / 代工 / 白牌')[2], /待实施/)
  assert.match(nov30.std.children[0].text, /早于快照/)

  const dec23 = load('2026-12-23')
  assert.equal(row(dec23.views, '酿造酱油')[1], 'GB/T 18186-2025《酱油质量通则》')
  assert.match(row(dec23.views, '委托生产 / 代工 / 白牌')[2], /现行/)
  assert.match(row(dec23.views, '食品标识监管')[2], /待实施.*83 天/)
  assert.match(dec23.views.std.children[0].text, /距今 0 天/)
  assert.match(dec23.panels.std.actions['copy-warn']().copy.split('\n')[1], /已于 2026-12-01 实施/)

  const mar2027 = load('2027-03-16').views
  assert.equal(row(mar2027, '预包装食品标签')[1], 'GB 7718-2025')
  assert.match(row(mar2027, '食品标识监管')[2], /现行/)
  assert.match(mar2027.std.children[0].text, /已超过 30 天/)

  const sep2027 = load('2027-09-01').views
  assert.equal(row(sep2027, '酿造食醋')[1], 'GB/T 18187-2026《食醋质量通则》')
})

test('所有提示词都明确要求先加载技能', () => {
  const { panels, registered } = load()
  const handlers = panels.std.actions
  for (const action of ['brief', 'vet', 'brand', 'variant', 'verify', 'favorite']) {
    const out = handlers[action]()
    assert.match(out.insert, /先调用 skill 工具加载 pick-goods 技能/)
  }
  assert.ok(registered.content.includes('标准号事实卡'))
})

test('收藏流程要求三处核对并明确不下单', () => {
  const { panels, registered } = load()
  const out = panels.std.actions.favorite().insert
  for (const word of ['个人中心', '我的收藏', '收藏成功', '已收藏', '只点一次', '不提交订单', '不支付']) {
    assert.ok(out.includes(word), '收藏提示词缺少: ' + word)
  }
  assert.match(registered.content, /收藏按钮是开关/)
  assert.match(registered.content, /个人中心 \/ 我的 → 收藏类入口/)
  assert.match(out, /各购物 App 通用/)
  assert.match(out, /以 screen 实际读到的文字为准/)
})

test('横向比品牌要求按同规格 SKU 核价并复核客服首答', () => {
  const { panels, registered } = load()
  const out = panels.std.actions.brand().insert
  for (const word of ['规格 / 款式面板', '默认选中的 SKU', '同一容量', '客服首答', '矛盾', '未确认']) {
    assert.ok(out.includes(word), '品牌提示词缺少: ' + word)
  }
  assert.match(registered.content, /客服首答要复核/)
  assert.match(registered.content, /默认选中的 SKU 可能不同/)
})

test('横向比品牌要求客服回复收口、耗材成本与条件化结论', () => {
  const { panels, registered } = load()
  const out = panels.std.actions.brand().insert
  for (const word of ['稍等', '链接、PDF、视频或商品卡', '耗材 / 配件单价', '标配数量', '更换周期', '仅供参考', '商品」tab', '店内优选', '安全验证', '有条件的性价比推荐', '执行标准 / 认证 / 耗材成本']) {
    assert.ok(out.includes(word), '品牌提示词缺少: ' + word)
  }
  assert.ok(out.length <= 2000, '品牌提示词超过 insert 上限')
  assert.match(registered.content, /客服回复要收口/)
  assert.match(registered.content, /耗材 \/ 配件成本单列/)
  assert.match(registered.content, /关键证据缺口要降级结论/)
  assert.match(registered.content, /京东实测要点/)
})
