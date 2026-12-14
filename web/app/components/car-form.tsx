"use client";

import { useEffect, useState, type FormEvent } from "react";
import { api, classes, message, type Car, type CarClass } from "../../lib/api";

type Item = { id: string; name: string };
type CatalogResult<T> = { items: T[]; classByYear?: Record<string, CarClass> };

function useCatalog<T>(path: string, delay = 0) {
  const [result, setResult] = useState<CatalogResult<T> & { path: string; error: string }>();

  useEffect(() => {
    if (!path) return;
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const data = await api<CatalogResult<T>>(path, { signal: controller.signal });
        if (!controller.signal.aborted) setResult({ ...data, path, error: "" });
      } catch (error) {
        if (!controller.signal.aborted) setResult({ path, items: [], error: message(error) });
      }
    }, delay);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [path, delay]);

  return {
    items: result?.path === path ? result.items : [],
    classByYear: result?.path === path ? result.classByYear : undefined,
    error: result?.path === path ? result.error : "",
    loading: Boolean(path && result?.path !== path),
  };
}

function Suggestions({ label, items, onSelect }: { label: string; items: Item[]; onSelect: (item: Item) => void }) {
  return <ul className="suggestions" aria-label={label}>
    {items.map(item => <li key={item.id}>
      <button type="button" className="secondary" onClick={() => onSelect(item)}>{item.name}</button>
    </li>)}
  </ul>;
}

export function CarForm({ car, onSaved, onCancel }: { car?: Car; onSaved: () => void; onCancel: () => void }) {
  const [make, setMake] = useState<Item>();
  const [model, setModel] = useState<Item>();
  const [makeSearch, setMakeSearch] = useState("");
  const [modelSearch, setModelSearch] = useState("");
  const [year, setYear] = useState(car?.year ? String(car.year) : "");
  const [manualClass, setManualClass] = useState<{ modelId?: string; year: string; value: CarClass }>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const query = makeSearch.trim().toLowerCase();
  const makes = useCatalog<Item>(!car && !make && query.length >= 2
    ? `/catalog?${new URLSearchParams({ search: query })}` : "", 450);
  const models = useCatalog<Item>(make ? `/catalog/models?${new URLSearchParams({ makeId: make.id })}` : "");
  const years = useCatalog<number>(car || model
    ? `/catalog/years?${new URLSearchParams(car
      ? { make: car.make, model: car.model }
      : { modelId: model!.id })}` : "");

  const visibleModels = models.items.filter(item => item.name.toLowerCase().includes(modelSearch.trim().toLowerCase()));
  const yearOptions = car
    ? [...new Set([car.year, ...years.items])].sort((a, b) => b - a)
    : years.items;
  const suggestedClass = years.classByYear?.[year];
  const selectedClass = manualClass && manualClass.modelId === model?.id && manualClass.year === year
    ? manualClass.value
    : suggestedClass ?? "";

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if ((!car && (!make || !model)) || !yearOptions.includes(Number(year))) return;
    const data = new FormData(event.currentTarget);
    const details = { year: Number(year), color: String(data.get("color") ?? "").trim() || null };
    const body = car ? details : {
      ...details, makeId: make?.id, modelId: model?.id,
      plate: data.get("plate"), carClass: data.get("carClass"),
    };

    setBusy(true);
    setError("");
    try {
      await api(car ? `/cars/${car.id}` : "/cars", { method: car ? "PATCH" : "POST", body: JSON.stringify(body) });
      onSaved();
    } catch (error) {
      setError(message(error));
    } finally {
      setBusy(false);
    }
  }

  return <form onSubmit={submit} className="fields">
    <fieldset className="fields" disabled={busy}>
      {car ? <p>{car.make} {car.model}</p> : <>
        <div className="picker">
          <label>Marca
            <input value={make?.name ?? makeSearch} placeholder="Ex.: Toyota" autoComplete="off" maxLength={80}
              onChange={event => {
                setMakeSearch(event.target.value); setMake(undefined); setModel(undefined);
                setModelSearch(""); setYear("");
              }} onKeyDown={event => { if (event.key === "Enter") event.preventDefault(); }} />
          </label>
          {makes.loading && <p role="status">Buscando marcas...</p>}
          {makes.error && <p className="error" role="alert">{makes.error}</p>}
          {!!makes.items.length && <Suggestions label="Sugestões de marcas" items={makes.items} onSelect={setMake} />}
          {!make && query.length >= 2 && !makes.loading && !makes.error && !makes.items.length && <p>Nenhuma marca encontrada.</p>}
        </div>
        <div className="picker">
          <label>Modelo
            <input value={model?.name ?? modelSearch} placeholder={make ? "Ex.: Corolla" : "Selecione a marca primeiro"}
              disabled={!make} autoComplete="off" maxLength={120}
              onChange={event => { setModelSearch(event.target.value); setModel(undefined); setYear(""); }}
              onKeyDown={event => { if (event.key === "Enter") event.preventDefault(); }} />
          </label>
          {models.loading && <p role="status">Consultando modelos...</p>}
          {models.error && <p className="error" role="alert">{models.error}</p>}
          {!model && !!visibleModels.length && <Suggestions label="Sugestões de modelos" items={visibleModels.slice(0, 15)}
            onSelect={item => { setModel(item); setYear(""); }} />}
          {make && !model && !models.loading && !models.error && !visibleModels.length && <p>Nenhum modelo encontrado nesta consulta.</p>}
        </div>
      </>}
      {years.loading && <p role="status">Consultando anos...</p>}
      {years.error && <p className="error" role="alert">{years.error}</p>}
      {(car || model) && !years.loading && !years.error && !years.items.length &&
        <p>{car ? "Você pode manter o ano cadastrado e editar a cor." : "O catálogo não informa os anos deste modelo."}</p>}
      <div className="form-grid">
        <label>Ano
          <select value={year} disabled={!yearOptions.length} required onChange={event => setYear(event.target.value)}>
            <option value="" disabled>{yearOptions.length ? "Selecione o ano" : model ? "Nenhum ano disponível" : "Selecione o modelo primeiro"}</option>
            {yearOptions.map(option => <option key={option} value={option}>{option}</option>)}
          </select>
        </label>
        <label>Cor<input name="color" placeholder="Ex.: Prata" defaultValue={car?.color ?? ""} maxLength={40} required={!car} /></label>
      </div>
      {!car && <div className="form-grid">
        <label>Placa<input name="plate" placeholder="ABC1D23" maxLength={8} required /></label>
        <label>Classe do veículo
          <select name="carClass" value={selectedClass} required
            onChange={event => setManualClass({ modelId: model?.id, year, value: event.target.value as CarClass })}>
            <option value="" disabled>Selecione a classe</option>
            {Object.entries(classes).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
          </select>
          {suggestedClass && selectedClass === suggestedClass && <small>Classe sugerida pela ficha técnica.</small>}
        </label>
      </div>}
      <div className="inline-fields">
        <button disabled={!year || (!car && !model)}>{busy ? "Salvando..." : car ? "Salvar alterações" : "Cadastrar e compartilhar"}</button>
        <button type="button" className="secondary" onClick={onCancel}>Cancelar</button>
      </div>
    </fieldset>
    {error && <p role="alert" className="error">{error}</p>}
  </form>;
}
