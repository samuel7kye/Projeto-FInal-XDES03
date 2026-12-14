"use client";

import { useEffect, useState } from "react";
import { api, message, type Car } from "../../lib/api";

type SpecResult = { items: { name: string; fields: Record<string, string | null> }[]; total: number };

export function CarSpecs({ car, onClose }: { car: Car; onClose: () => void }) {
  const [result, setResult] = useState<SpecResult>();
  const [error, setError] = useState("");
  const { make, model, year } = car;

  useEffect(() => {
    const controller = new AbortController();
    const query = new URLSearchParams({ make, model, year: String(year) });
    api<SpecResult>(`/catalog/specs?${query}`, { signal: controller.signal })
      .then(data => { if (!controller.signal.aborted) setResult(data); })
      .catch(error => { if (!controller.signal.aborted) setError(message(error)); });
    return () => controller.abort();
  }, [make, model, year]);

  return <section className="panel" id="car-specs" aria-label="Ficha técnica">
    <div className="selection">
      <h2>{make} {model} · {year}</h2>
      <button type="button" className="secondary" onClick={onClose}>Fechar ficha</button>
    </div>
    {error && <p className="error" role="alert">{error}</p>}
    {!result && !error && <p role="status">Consultando ficha técnica...</p>}
    {result?.items.length === 0 && <p>Ficha técnica indisponível para este veículo.</p>}
    {result && result.total > result.items.length && <p>Exibindo {result.items.length} de {result.total} versões.</p>}
    {result?.items.map((spec, index) => {
      const fields = Object.entries(spec.fields).filter(([, value]) => value != null && value !== "");
      return <details key={index} className="reference-year" open={index === 0}>
        <summary>{spec.name}</summary>
        {fields.length ? <dl className="spec-list">{fields.map(([label, value]) =>
          <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl> : <p>Sem especificações para esta versão.</p>}
      </details>;
    })}
  </section>;
}
