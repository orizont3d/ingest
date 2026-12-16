// SPDX-FileCopyrightText: 2026 Alexa Cristina (MapTheClouds)
// SPDX-License-Identifier: MIT
// A small XML reader for KML and GPX: no DOM (a Worker has none), no DTD, no entities beyond the five and the numeric
// ones, so a billion-laughs file has nothing to expand. Elements keep local names (the prefix is dropped).
import { UserDataError } from './types.js';

export interface XNode { name: string; attrs: Record<string, string>; children: XNode[]; text: string }

const ENT: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
function decode(s: string): string {
  if (!s.includes('&')) return s;
  return s.replace(/&(#x[0-9a-fA-F]+|#\d+|[a-z]+);/g, (m, e: string) => {
    if (e[0] === '#') {
      const cp = e[1] === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(cp) && cp > 8 && cp < 0x110000 && !(cp >= 0xd800 && cp < 0xe000) ? String.fromCodePoint(cp) : '';
    }
    return ENT[e] ?? m;
  });
}
const local = (n: string) => n.slice(n.indexOf(':') + 1);

export function parseXml(src: string, maxDepth = 64): XNode {
  if (/<!DOCTYPE/i.test(src) || /<!ENTITY/i.test(src)) throw new UserDataError('XML_DOCTYPE');
  const root: XNode = { name: '#root', attrs: {}, children: [], text: '' };
  const stack: XNode[] = [root];
  let i = 0;
  const n = src.length;
  while (i < n) {
    const lt = src.indexOf('<', i);
    const top = stack[stack.length - 1];
    if (lt < 0) { top.text += decode(src.slice(i)); break; }
    if (lt > i) top.text += decode(src.slice(i, lt));
    if (src.startsWith('<!--', lt)) { const e = src.indexOf('-->', lt + 4); if (e < 0) throw new UserDataError('XML_INVALID', 'comment'); i = e + 3; continue; }
    if (src.startsWith('<![CDATA[', lt)) { const e = src.indexOf(']]>', lt + 9); if (e < 0) throw new UserDataError('XML_INVALID', 'cdata'); top.text += src.slice(lt + 9, e); i = e + 3; continue; }
    if (src.startsWith('<?', lt)) { const e = src.indexOf('?>', lt + 2); if (e < 0) throw new UserDataError('XML_INVALID', 'pi'); i = e + 2; continue; }
    if (src.startsWith('</', lt)) {
      const e = src.indexOf('>', lt);
      if (e < 0) throw new UserDataError('XML_INVALID', 'close');
      const name = local(src.slice(lt + 2, e).trim());
      if (stack.length < 2 || stack[stack.length - 1].name !== name) throw new UserDataError('XML_INVALID', `mismatched </${name.slice(0, 40)}>`);
      stack.pop(); i = e + 1; continue;
    }
    // An open tag: find its end, skipping quoted attribute values.
    let j = lt + 1; let q = '';
    for (; j < n; j++) { const c = src[j]; if (q) { if (c === q) q = ''; } else if (c === '"' || c === "'") q = c; else if (c === '>') break; }
    if (j >= n) throw new UserDataError('XML_INVALID', 'open tag');
    let body = src.slice(lt + 1, j);
    const selfClose = body.endsWith('/');
    if (selfClose) body = body.slice(0, -1);
    const m = /^([^\s/>]+)/.exec(body);
    if (!m) throw new UserDataError('XML_INVALID', 'tag name');
    const node: XNode = { name: local(m[1]), attrs: {}, children: [], text: '' };
    const re = /([^\s=/>]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
    let a: RegExpExecArray | null;
    const rest = body.slice(m[0].length);
    while ((a = re.exec(rest))) node.attrs[local(a[1])] = decode(a[2] ?? a[3] ?? '');
    top.children.push(node);
    if (!selfClose) { if (stack.length > maxDepth) throw new UserDataError('XML_INVALID', 'too deep'); stack.push(node); }
    i = j + 1;
  }
  if (stack.length !== 1) throw new UserDataError('XML_INVALID', 'unclosed element');
  if (!root.children.length) throw new UserDataError('XML_INVALID', 'no root');
  return root.children[0];
}

export function* walk(n: XNode): Generator<XNode> {
  const todo: XNode[] = [n];
  while (todo.length) { const c = todo.pop() as XNode; yield c; for (let k = c.children.length - 1; k >= 0; k--) todo.push(c.children[k]); }
}
export const child = (n: XNode, name: string) => n.children.find((c) => c.name === name);
export const childText = (n: XNode, name: string) => child(n, name)?.text.trim() ?? '';
