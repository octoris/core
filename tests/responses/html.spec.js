import { test } from 'node:test'
import assert from 'node:assert/strict'
import { html, json, send, unsafeHtml } from '../../lib/index.js'

const evil = '"\'><script>alert(1)</script>&'
const escaped = '&quot;&#39;&gt;&lt;script&gt;alert(1)&lt;/script&gt;&amp;'

/**
 * Checks for a mistake that says what is wrong and shows an example
 * @sig explains : (() -> a, RegExp) -> undefined
 */
function explains (fn, pattern) {
  assert.throws(fn, error => {
    assert.match(error.message, pattern)
    assert.match(error.message, /\n\nTry something like this:\n\n {4}\S/)

    return true
  })
}

test('html escapes every value', () => {
  assert.equal(html`<h1>${evil}</h1>`.html, `<h1>${escaped}</h1>`)
  assert.equal(html`<a title="${evil}" class='${evil}'>`.html, `<a title="${escaped}" class='${escaped}'>`)
  assert.equal(html`<!-- it's ${'-->'} --><p>${evil}</p>`.html, `<!-- it's --&gt; --><p>${escaped}</p>`)
  assert.equal(`${html`<b>${'<'}</b>`}`, '<b>&lt;</b>')
})

test('html shows text, numbers, lists, dates and urls, and nothing for empty values', () => {
  assert.equal(html`${0} ${1n} ${'a'}`.html, '0 1 a')
  assert.equal(html`${null}${undefined}${true}${false}${''}`.html, '')
  assert.equal(html`${['<', [1, null]]}`.html, '&lt;1')
  assert.equal(html`${new URL('http://a.b/?c&d')}`.html, 'http://a.b/?c&amp;d')
  assert.match(html`${new Date(0)}`.html, /19(?:69|70)/)
})

test('html uses other pieces of html as they are', () => {
  const items = ['a', '<'].map(item => html`<li>${item}</li>`)

  assert.equal(html`<ul>${items}</ul>`.html, '<ul><li>a</li><li>&lt;</li></ul>')
  assert.equal(html`<p>${unsafeHtml('<b>hi</b>')}</p>`.html, '<p><b>hi</b></p>')
  assert.equal(html`<p title="${html`<i class="${'a'}">`}">`.html, '<p title="<i class=&quot;a&quot;>">')
})

test('html can not be faked with data', () => {
  const fake = JSON.parse(JSON.stringify(html`<b>`))

  explains(() => html`${fake}`, /can not show an object/)
  explains(() => send(200, fake), /I can send a string/)
})

test('html removes links that run a script', () => {
  for (const url of ['javascript:alert(1)', ' JaVaScRiPt:alert(1)', 'java\nscript:alert(1)', '\u0001javascript\t:alert(1)']) {
    assert.equal(html`<a class="b" href="${url}">a</a>`.html, '<a class="b" href="#">a</a>')
    assert.equal(html`<form action='${url}'></form>`.html, '<form action=\'#\'></form>')
  }

  assert.equal(html`<a href="${'javascript'}:${'alert(1)'}" id="${1}">`.html, '<a href="#" id="1">')
  assert.equal(html`<a href="${'java'}${['script', ':a']}">`.html, '<a href="#">')
  assert.equal(html`<a href="java${'script:a'}">`.html, '<a href="#">')
  assert.equal(html`<a ${'href'}="${'javascript:a'}">`.html, '<a href="#">')
  assert.equal(html`<a href="/a?b=${'javascript:a'}&c=${1}">`.html, '<a href="/a?b=javascript:a&c=1">')
  assert.equal(html`<a title="${'javascript: the good parts'}" href="${'https://a.b/?c=1&d'}">`.html,
    '<a title="javascript: the good parts" href="https://a.b/?c=1&amp;d">')
})

test('html takes the names of attributes and tags, and nothing else between them', () => {
  assert.equal(html`<input ${true && 'checked'} ${false} ${null}>`.html, '<input checked  >')
  assert.equal(html`<input ${html`value="${evil}"`}>`.html, `<input value="${escaped}">`)
  assert.equal(html`<${'h1'}>a</${'h1'}>`.html, '<h1>a</h1>')
  assert.equal(html`<h${2} data-${'id'}="${'"'}">a</h${2}>`.html, '<h2 data-id="&quot;">a</h2>')

  for (const value of ['a=b', 'a b', 'onclick', 'srcdoc', 'script', '"', '>', '/']) {
    explains(() => html`<input ${value}>`, /between the attributes/)
  }
})

test('html explains where a value can not be made safe', () => {
  explains(() => html`<a href=${'a'}>`, /attribute without quotes/)
  explains(() => html`<a class="a" href=/users/${'a'}>`, /attribute without quotes/)
  explains(() => html`<script>const a = "${'a'}"</script>`, /inside of a <script> tag/)
  explains(() => html`<STYLE media="a">p { color: ${'a'} }</STYLE>`, /inside of a <style> tag/)
  explains(() => html`<b onclick="run('${'a'}')">`, /the onclick attribute/)
  explains(() => html`<iframe srcdoc="${'a'}">`, /the srcdoc attribute/)
  assert.equal(html`<script src="${'/a.js'}"></script><p>${'<'}</p>`.html, '<script src="/a.js"></script><p>&lt;</p>')
  assert.equal(html`<script>if (a < b) {}</script><p>${'<'}</p>`.html, '<script>if (a < b) {}</script><p>&lt;</p>')
  assert.equal(html`<p>1 < 2 = ${'<'}</p>`.html, '<p>1 < 2 = &lt;</p>')
})

test('html explains values it can not show', () => {
  explains(() => html`${Promise.resolve(1)}`, /a promise[^]*await missing/)
  explains(() => html`${{ a: 1 }}`, /an object/)
  explains(() => html`${Object.create(null)}`, /an object/)
  explains(() => html`${() => 1}`, /a function/)
  explains(() => html`${Symbol('a')}`, /a symbol/)
  explains(() => html('<b>'), /Put the template right after html/)
  explains(() => unsafeHtml(1), /string for unsafeHtml/)
})

test('send() takes html, the response is still plain text', () => {
  assert.deepEqual(send(200, html`<p>${'<'}</p>`), send(200, '<p>&lt;</p>'))
  assert.throws(() => send(200, json(200, 1)), /I got a response/)
})
