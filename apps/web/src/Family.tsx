import { haptic } from "./telegram";
import { useRef, useState } from "react";
import { UsersRound, Copy } from "lucide-react";
import { z } from "zod";

const role = z.enum(["owner", "member"]);
export const familySchema = z.object({
  id: z.uuid(),
  role,
  invitation: z.string().nullable(),
  members: z.array(
    z.object({ id: z.uuid(), name: z.string(), role, self: z.boolean() }),
  ),
});
const issued = z.object({ code: z.string(), expires: z.string() });
type Family = z.infer<typeof familySchema>;
interface Props {
  family?: Family;
  send: (body: unknown) => Promise<unknown>;
}

export function FamilyPanel({ family, send }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [joining, setJoining] = useState(false);
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [invite, setInvite] = useState<z.infer<typeof issued>>();
  const [confirm, setConfirm] = useState<{ name: string; id: string }>();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  const owner = family?.role === "owner";
  const active =
    family?.invitation && Date.parse(family.invitation) > Date.now();
  async function act(type: string) {
    setError("");
    setPending(true);
    try {
      const result = await send({
        type,
        spaceId: family?.id,
        nickname: name.trim(),
        code: code.trim(),
        memberId: confirm?.id,
      });
      haptic("success");
      setInvite(type === "invite" ? issued.parse(result) : undefined);
      setCopied(false);
      setConfirm(undefined);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Не удалось обновить данные.");
    } finally {
      setPending(false);
    }
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(invite!.code);
      setCopied(true);
    } catch {
      setError("Выдели код и скопируй вручную.");
    }
  }
  return (
    <>
      <button
        id="family-menu"
        className="text-button"
        onClick={() => dialog.current?.showModal()}
      >
        <UsersRound size={18} />
        {family ? "Участники" : "Семья"}
      </button>
      <dialog
        className="family-panel"
        ref={dialog}
        aria-labelledby="family-heading"
        onClose={() => {
          setError("");
          setConfirm(undefined);
          setCode("");
          setInvite(undefined);
        }}
      >
        <div className="heading">
          <h2 id="family-heading">Семейный бюджет</h2>
          <button
            className="close"
            aria-label="Закрыть"
            onClick={() => dialog.current?.close()}
          >
            ×
          </button>
        </div>
        <p className="helper">
          Участники видят и могут изменять все общие счета и операции. Личный
          бюджет доступен только тебе.
        </p>
        {!family ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void act(joining ? "join" : "create");
            }}
          >
            <div className="switch">
              <button
                type="button"
                aria-pressed={!joining}
                onClick={() => {
                  setJoining(false);
                  setError("");
                }}
              >
                Создать
              </button>
              <button
                type="button"
                aria-pressed={joining}
                onClick={() => {
                  setJoining(true);
                  setError("");
                }}
              >
                По коду
              </button>
            </div>
            <label>
              Твоё имя в семье
              <input
                id="nickname"
                autoComplete="off"
                maxLength={32}
                placeholder="Как тебя называть?"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </label>
            {joining && (
              <label>
                Код приглашения
                <input
                  id="join-code"
                  autoComplete="off"
                  spellCheck={false}
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                />
              </label>
            )}
            <button
              className="primary"
              disabled={pending || !name.trim() || (joining && !code.trim())}
            >
              {joining ? "Присоединиться" : "Создать семью"}
            </button>
          </form>
        ) : confirm ? (
          <div>
            <h2>
              {owner
                ? "Закрыть доступ для " + confirm.name + "?"
                : "Выйти из семьи?"}
            </h2>
            <p className="helper">
              Общие записи сохранятся у семьи. Для возвращения понадобится новое
              приглашение.
            </p>
            <div className="actions">
              <button onClick={() => setConfirm(undefined)}>Отмена</button>
              <button
                className="danger"
                disabled={pending}
                onClick={() => act(owner ? "remove" : "leave")}
              >
                {owner ? "Исключить" : "Выйти"}
              </button>
            </div>
          </div>
        ) : (
          <>
            {family.members.map((member) => (
              <div className="member" key={member.id}>
                <span>
                  {member.name}
                  {member.self ? " · ты" : ""}
                  <small>
                    {member.role === "owner" ? "Владелец" : "Участник"}
                  </small>
                </span>
                {owner && !member.self && (
                  <button
                    className="remove"
                    disabled={pending}
                    onClick={() => setConfirm(member)}
                  >
                    Исключить
                  </button>
                )}
              </div>
            ))}
            {owner ? (
              <>
                {active && invite && invite.expires === family.invitation && (
                  <div className="invite">
                    <code id="invite-code">{invite.code}</code>
                    <button className="text-button" onClick={copy}>
                      <Copy size={16} />
                      {copied ? "Скопировано" : "Скопировать"}
                    </button>
                  </div>
                )}
                <p className="helper">
                  {active
                    ? "Код действует до " +
                      new Date(family.invitation!).toLocaleTimeString("ru-RU") +
                      ". Новый код отменит предыдущий."
                    : "Одноразовый код действует 30 минут. Передай его только тому, кому доверяешь."}
                </p>
                <button
                  id="issue"
                  className="primary"
                  disabled={pending}
                  onClick={() => act("invite")}
                >
                  {active ? "Создать новый код" : "Пригласить по коду"}
                </button>
                {active && (
                  <button
                    className="remove"
                    disabled={pending}
                    onClick={() => act("cancel")}
                  >
                    Отозвать код
                  </button>
                )}
              </>
            ) : (
              <button
                className="remove"
                onClick={() => setConfirm(family.members.find((m) => m.self))}
              >
                Выйти из семьи
              </button>
            )}
          </>
        )}
        <p role="alert">{error}</p>
      </dialog>
    </>
  );
}
