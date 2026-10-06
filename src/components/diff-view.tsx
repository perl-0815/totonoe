'use client';
import { useMemo } from 'react';
import { diffChars, diffLines } from 'diff';

export function DiffView({ original, result }: { original: string; result: string }) {
  const changes = useMemo(() => {
    const fine = original.length + result.length < 20_000;
    return (fine ? diffChars(original, result, { timeout: 200 }) : diffLines(original, result, { timeout: 200 })) ?? null;
  }, [original, result]);
  if (!changes) return <div className="diff-fallback"><p>変更箇所が多いため、原文と整形後を左右で比較してください。</p></div>;
  return <div className="diff-content" tabIndex={0} aria-label="変更箇所。取り消し線は削除、下線は追加です。">{changes.map((part, index) => part.removed ? <del key={index}>{part.value}</del> : part.added ? <ins key={index}>{part.value}</ins> : <span key={index}>{part.value}</span>)}</div>;
}
