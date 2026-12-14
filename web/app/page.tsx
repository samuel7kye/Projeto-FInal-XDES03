"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { api, ApiError, classes, message, type Car, type CarClass, type Member } from "../lib/api";
import { CarForm } from "./components/car-form";
import { CarSpecs } from "./components/car-specs";

function AuthForm({ onEnter }: { onEnter: (member: Member) => void }) {
  const [signup, setSignup] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(event.currentTarget));
    setBusy(true);
    setError("");
    try {
      onEnter(await api<Member>(signup ? "/auth/register" : "/auth/login", {
        method: "POST", body: JSON.stringify(data),
      }));
    } catch (error) {
      setError(message(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="panel auth">
      <h2>{signup ? "Crie sua conta" : "Entre na garagem"}</h2>
      <form onSubmit={submit} className="fields">
        {signup && <label>Nome<input name="name" autoComplete="name" minLength={2} maxLength={80} required /></label>}
        <label>E-mail<input name="email" type="email" autoComplete="email" maxLength={254} required /></label>
        <label>Senha<input name="password" type="password" autoComplete={signup ? "new-password" : "current-password"}
          minLength={8} maxLength={128} required /></label>
        {error && <p className="error" role="alert">{error}</p>}
        <button disabled={busy}>{busy ? "Aguarde..." : signup ? "Criar conta" : "Entrar"}</button>
        <button type="button" className="secondary" disabled={busy}
          onClick={() => { setSignup(!signup); setError(""); }}>
          {signup ? "Já tenho conta" : "Ainda não tenho conta"}
        </button>
      </form>
    </section>
  );
}

function Garage({ member, onExit }: { member: Member; onExit: () => void }) {
  const [cars, setCars] = useState<Car[]>();
  const [filter, setFilter] = useState<CarClass | "">("");
  const [onlyMine, setOnlyMine] = useState(false);
  const [form, setForm] = useState<"new" | Car | null>(null);
  const [confirmRemoval, setConfirmRemoval] = useState<string>();
  const [specs, setSpecs] = useState<Car>();
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setCars(await api<Car[]>("/cars"));
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) onExit();
      else setError(message(error));
    }
  }, [onExit]);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    if (form) document.getElementById("car-form")?.scrollIntoView({ block: "start" });
  }, [form]);
  useEffect(() => {
    if (specs) document.getElementById("car-specs")?.scrollIntoView({ block: "start" });
  }, [specs]);

  async function act(path: string, method: string, success: string) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await api(path, { method });
      if (path === "/auth/logout") onExit();
      else {
        setNotice(success);
        await load();
      }
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) onExit();
      else {
        setError(message(error));
        await load();
      }
    } finally {
      setBusy(false);
    }
  }

  const visible = cars?.filter(car => (!filter || filter === car.carClass) && (!onlyMine || car.own));

  return (
    <>
      <section className="hero">
        <div><p className="greeting">Olá, {member.name}</p><h1>Garagem Coletiva</h1>
          <p>Cadastre seu carro para usar os veículos da comunidade. Para retirar um esportivo, compartilhe um esportivo.</p></div>
        <button className="secondary" disabled={busy} onClick={() => act("/auth/logout", "POST", "")}>Sair</button>
      </section>
      <div className="toolbar">
        <div className="filters">
          <label>Classe<select value={filter} onChange={event => setFilter(event.target.value as CarClass | "")}>
            <option value="">Todas as classes</option>
            {Object.entries(classes).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
          </select></label>
          <label className="check"><input type="checkbox" checked={onlyMine} onChange={event => setOnlyMine(event.target.checked)} /> Meus carros</label>
        </div>
        <button aria-expanded={form === "new"} aria-controls={form === "new" ? "car-form" : undefined}
          onClick={() => setForm(form === "new" ? null : "new")}>
          {form === "new" ? "Fechar cadastro" : "Cadastrar carro"}
        </button>
      </div>
      {form && <section className="panel" id="car-form">
        <h2>{form === "new" ? "Cadastrar carro" : "Editar carro"}</h2>
        <CarForm key={form === "new" ? form : form.id} car={form === "new" ? undefined : form}
          onCancel={() => setForm(null)}
          onSaved={() => {
            setForm(null); setError("");
            setNotice(form === "new" ? "Carro cadastrado e compartilhado." : "Alterações salvas.");
            if (form !== "new" && specs?.id === form.id) setSpecs(undefined);
            void load();
          }} />
      </section>}
      {specs && <CarSpecs key={specs.id} car={specs} onClose={() => setSpecs(undefined)} />}
      {notice && <p className="notice" role="status">{notice}</p>}
      {error && <p className="error" role="alert">{error}</p>}
      <section aria-label="Veículos da garagem" className="car-grid">
        {!visible && !error && <p role="status">Carregando veículos...</p>}
        {!visible && error && <button className="secondary" onClick={() => { setError(""); void load(); }}>Tentar novamente</button>}
        {visible?.length === 0 && <p className="empty">{cars?.length === 0 ? "A garagem ainda está vazia." : "Nenhum carro para este filtro."}</p>}
        {visible?.map(car => (
          <article className="car" key={car.id}>
            <h2>
              <span className="car-make">{car.make}</span>{" "}
              <span className="car-model">{car.model}</span>
            </h2>
            <p className="car-class">{classes[car.carClass]}</p>
            <p>{car.year} · {car.owner.name}{car.color ? ` · ${car.color}` : ""}</p>
            {car.plate && <p className="plate">{car.plate}</p>}
            <div className="car-action">
              {car.myLoanId ? <button className="secondary" disabled={busy}
                onClick={() => act(`/loans/${car.myLoanId}/return`, "PATCH", "Carro devolvido.")}>Devolver</button>
                : car.reason ? <p>{car.reason}</p>
                : <button disabled={busy} onClick={() => act(`/cars/${car.id}/loans`, "POST", "Retirada registrada.")}>Retirar carro</button>}
              <div className="inline-fields">
                <button className="secondary" onClick={() => setSpecs(car)}>Ficha técnica</button>
                {car.own && <>
                  <button className="secondary" disabled={busy} onClick={() => setForm(car)}>Editar</button>
                  <button className="secondary" disabled={busy || car.reason === "Em uso"}
                    onClick={() => setConfirmRemoval(car.id)}>Excluir</button>
                </>}
              </div>
              {confirmRemoval === car.id && <div className="removal">
                <p>Excluir {car.make} {car.model} da garagem?</p>
                <div className="inline-fields">
                  <button className="danger" disabled={busy} onClick={() => {
                    setConfirmRemoval(undefined);
                    if (form !== "new" && form?.id === car.id) setForm(null);
                    if (specs?.id === car.id) setSpecs(undefined);
                    void act(`/cars/${car.id}`, "DELETE", "Carro excluído da garagem.");
                  }}>Confirmar exclusão</button>
                  <button className="secondary" onClick={() => setConfirmRemoval(undefined)}>Cancelar</button>
                </div>
              </div>}
            </div>
          </article>
        ))}
      </section>
    </>
  );
}
//O useEffect chama loadSession quando a página abre
//member representa 3 estados: undefined -> verificando sessão.
//null -> precisa dos dados de login (formulario)
//dados do membro -> login feito e o usuario ganha acesso à
export default function Home() {
  const [member, setMember] = useState<Member | null>();
  const [error, setError] = useState("");
  const exit = useCallback(() => setMember(null), []);
  const loadSession = useCallback(async () => {
    setError("");
    try {
      setMember(await api<Member>("/auth/me"));
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) setMember(null);
      else setError(message(error));
    }
  }, []);

  useEffect(() => { void loadSession(); }, [loadSession]);

  return <main>
    {member ? <Garage member={member} onExit={exit} /> : (
      <div className="welcome">
        <section className="intro">
          <h1>Garagem Coletiva</h1>
          <p>Compartilhe seu carro com os membros da garagem e use os veículos que eles disponibilizam.</p>
        </section>
        {error ? <section className="panel"><p className="error" role="alert">{error}</p>
          <button className="secondary" onClick={loadSession}>Tentar novamente</button></section>
          : member === undefined ? <p role="status">Verificando sessão...</p> : <AuthForm onEnter={setMember} />}
      </div>
    )}
  </main>;
}
