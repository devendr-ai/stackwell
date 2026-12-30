import { RotatingPanel } from "@/components/rotating-panel";
import { rotatingStatus } from "@/services/rotating-status";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Submit } from "@/components/client";
import { Back, Badge, CardTile, Field, Notice, PageHeader, Panel, SourceBadge, VerifyBadge } from "@/components/ui";
import { cardRevisions, searchCatalog } from "@/catalog/service";
import { nextRenewal } from "@/domain/benefits";
import { CATEGORIES, categoryLabel } from "@/domain/categories";
import { daysBetween, quarterOf, today } from "@/domain/dates";
import { resolveRule } from "@/domain/engine";
import { rate, ruleCap, ruleTarget } from "@/lib/describe";
import { NotFoundError } from "@/lib/errors";
import { ago, dateShort, inDays, money, money0, num } from "@/lib/format";
import { requireUser } from "@/lib/session";
import { cardBenefits } from "@/services/benefits";
import { getWallet, getWalletItem, listTransactions } from "@/services/wallet";
import { cardValues } from "@/services/card-value";
import { redemptions, verdictOf } from "@/domain/card-detail";
import { VerdictStamp } from "@/components/verdict-stamp";
import { PointsCalculator } from "@/components/points-calculator";
import { identifyCardAction, mergeCardAction, addTxnAction, correctionAction, deleteTxnAction, removeCardAction, selectionAction, snapshotAction, toggleActiveAction, updateCardAction } from "../../actions";

export const metadata = { title: "Card" };
const cents = (c: number | null) => (c == null ? "" : (c / 100).toFixed(2));

export default async function CardPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const { id } = await params;
  const rotatingHere = (await rotatingStatus(user.id)).filter((x) => x.cardId === id);
  const item = await getWalletItem(user.id, id).catch((e) => { if (e instanceof NotFoundError) notFound(); throw e; });
  const { uc, card, program } = item;
  const on = today();
  const quarter = quarterOf(on);
  const back = `/wallet/${uc.id}`;
  const needsType = item.isCustom && !!uc.connectionId;
  const mergeTargets = uc.connectionId ? (await getWallet(user.id)).filter((w) => !w.uc.connectionId && w.uc.id !== uc.id) : [];
  const mergeForm = mergeTargets.length > 0 && (
    <form action={mergeCardAction} className="mt-2 flex flex-wrap gap-2">
      <input type="hidden" name="id" value={uc.id} />
      <label className="sr-only" htmlFor="merge">Card added by hand</label>
      <select id="merge" name="manualId" className="input max-w-sm" required defaultValue="">
        <option value="" disabled>Choose the card you added by hand</option>
        {mergeTargets.map((w) => <option key={w.uc.id} value={w.uc.id}>{w.displayName}{w.uc.last4 ? ` ·${w.uc.last4}` : ""}</option>)}
      </select>
      <Submit className="btn btn-secondary" confirm="Merge into the card you chose? This synced copy will be removed and the bank link moves to that card.">Merge</Submit>
    </form>
  );
  const [txns, revisions, catalog, values] = await Promise.all([listTransactions(user.id, { userCardId: uc.id, limit: 15 }), item.isCustom ? [] : cardRevisions(card.id), needsType ? searchCatalog("", 500) : [], cardValues(user.id).catch(() => [])]);
  const value = values.find((v) => v.cardId === uc.id) ?? null;
  const feeCents = card.annualFeeCents ?? 0;
  const verdict = verdictOf(value ?? { verdict: feeCents ? "too_early" : "no_fee", feeCents, gotBackCents: 0, gapCents: feeCents });
  const renewal = nextRenewal(uc.feeRenewsOn, uc.openedOn, on);
  const renewalSource = uc.feeRenewsOn ? (uc.feeRenewsSource === "bank" ? "from your bank's last annual fee charge" : "entered by you") : uc.openedOn ? "from the open date" : null;
  const benefits = cardBenefits(item);
  const manual = uc.dataSource === "manual";
  const liveOffers = card.welcomeOffers.filter((w) => !w.expiresOn || w.expiresOn >= on);
  const lapsedOffers = card.welcomeOffers.filter((w) => w.expiresOn && w.expiresOn < on);

  return (
    <>
      <PageHeader
        title={item.displayName}
        sub={<span className="flex flex-wrap items-center gap-2">{card.issuerName} · {card.name} · {card.network} <SourceBadge source={uc.dataSource} /> <VerifyBadge verification={card.verification} lastReviewed={card.lastReviewed} isCustom={item.isCustom} /> {!uc.isActive && <Badge>Inactive</Badge>}</span>}
        actions={<>
          <form action={toggleActiveAction}><input type="hidden" name="id" value={uc.id} /><input type="hidden" name="active" value={String(!uc.isActive)} /><Back href={back} /><Submit className="btn btn-secondary">{uc.isActive ? "Mark inactive" : "Mark active"}</Submit></form>
          <Link href="/wallet" className="btn btn-ghost">Back to wallet</Link>
        </>}
      />

      {needsType && (
        <div className="mb-4"><Notice tone="warn" title="Which card is this?">
          <p>Your bank reported this account as “{card.name}”, which did not clearly match a card in the catalog. Until you pick one, it earns a placeholder 1% on everything.</p>
          <form action={identifyCardAction} className="mt-2 flex flex-wrap gap-2">
            <input type="hidden" name="id" value={uc.id} />
            <label className="sr-only" htmlFor="ident">Card</label>
            <select id="ident" name="catalogCardId" className="input max-w-sm" required defaultValue="">
              <option value="" disabled>Choose the card</option>
              {catalog.map((c) => <option key={c.id} value={c.id}>{c.issuerName}: {c.name}</option>)}
            </select>
            <Submit className="btn btn-primary">Set card</Submit>
          </form>
          {mergeForm && <><p className="mt-3 font-medium">Or, already added this card by hand?</p><p className="text-[13px]">Merge into it to keep its open date, credits, and history.</p>{mergeForm}</>}
          <p className="mt-2 text-[12.5px]">Not listed? Leave it, and edit its rates as a custom card later.</p>
        </Notice></div>
      )}
      {card.verification === "unverified" && !item.isCustom && <div className="mb-4"><Notice tone="warn" title="Unverified sample terms">These terms come from Stackwell&apos;s starter catalog and have never been reviewed against the issuer&apos;s current terms. Treat rates, fees, and credits as a starting point and confirm them with your issuer.</Notice></div>}
      {card.status === "discontinued" && <div className="mb-4"><Notice tone="info">This card is no longer open to new applicants. Terms shown apply to existing cardholders.</Notice></div>}

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <div className="grid gap-6 2xl:grid-cols-2">
            <Panel title="Annual fee" actions={feeCents > 0 ? <Link className="link text-sm" href="/card-value">All cards</Link> : undefined}>
              <div className="flex items-start gap-4">
                <div className="min-w-0 flex-1 text-sm">
                  <p>{feeCents ? <>Your <strong>{money0(feeCents)}</strong> fee {renewal ? <>renews <strong className="text-accent">{dateShort(renewal)}</strong> ({inDays(daysBetween(on, renewal))}).</> : <>renews once a year. Add the open date below to see when.</>}</> : "This card has no annual fee."}</p>
                  <p className="mt-3 font-semibold">{verdict.question} <span className={verdict.tone === "good" ? "text-good" : verdict.tone === "warn" ? "text-warn" : verdict.tone === "danger" ? "text-danger" : "text-muted"}>{verdict.answer}</span></p>
                  <p className="mt-1 text-muted">{verdict.detail}</p>
                </div>
                <VerdictStamp verdict={verdict} />
              </div>
              {feeCents > 0 && value && (
                <details className="group mt-3">
                  <summary className="link cursor-pointer list-none text-sm font-semibold [&::-webkit-details-marker]:hidden"><span className="group-open:hidden">See the calculation ›</span><span className="hidden group-open:inline">Hide the calculation</span></summary>
                  <dl className="num mt-2 space-y-1.5 rounded-xl bg-surface-2 p-3 text-sm">
                    <div className="text-[12.5px] text-muted">Since {dateShort(value.from)}</div>
                    {([["Credits you used", value.creditsCents], ["Card-linked offer savings", value.offerSavingsCents], ["Rewards above a 2% card", value.extraRewardsCents], ["Annual fee", -value.feeCents]] as [string, number][]).map(([l, c]) => (
                      <div key={l} className="flex justify-between gap-3"><dt>{l}</dt><dd className={`font-semibold ${c < 0 ? "text-danger" : "text-good"}`}>{c < 0 ? "−" : "+"}{money0(Math.abs(c))}</dd></div>
                    ))}
                    <div className="text-[12px] text-muted">Rewards: earned {money0(value.earnedCents)} on {money0(value.spendCents)}; a no-fee 2% card would earn {money0(value.baselineCents)}.</div>
                    <div className="flex justify-between gap-3 border-t border-line pt-2 font-bold"><dt>Net value</dt><dd className={value.netCents >= 0 ? "text-good" : "text-danger"}>{value.netCents < 0 ? "−" : "+"}{money0(Math.abs(value.netCents))}</dd></div>
                  </dl>
                </details>
              )}
            </Panel>
            <Panel title={program.kind === "cash" ? "Rewards" : "Your points are worth"} actions={<Link className="link text-sm" href="/settings#valuations">Change value</Link>}>
              {program.kind === "cash" ? <p className="text-sm text-muted">Cash back is worth its face value{uc.rewardBalance != null ? <>: <strong className="text-good">{money(uc.rewardBalance)}</strong> on hand</> : ""}.</p>
                : <PointsCalculator redemptions={redemptions(program.id, program.kind, item.cpp)} points={uc.rewardBalance} unit={program.unitLabel} programName={program.name} />}
            </Panel>
          </div>
          {rotatingHere.length > 0 && <RotatingPanel cards={rotatingHere} back={`/wallet/${uc.id}`} />}
          <Panel id="rules" title="Earning rules" sub={`${program.name} · valued at ${item.cpp}¢ per ${program.kind === "cash" ? "1% (face value)" : "point"}`} actions={<Link className="link text-sm" href="/settings#valuations">Adjust valuation</Link>}>
            <ul className="divide-y divide-line">
              {card.rules.map((r) => {
                const res = resolveRule(r, uc, on);
                const needsPick = r.kind === "choice" || r.kind === "top_category" || (r.kind === "rotating" && !rotatingHere.some((x) => x.ruleKey === r.key && x.current.entry));
                const options = r.kind === "rotating" ? (r.cycle === quarter && r.categories.length ? r.categories : CATEGORIES.filter((c) => c.id !== "other").map((c) => c.id)) : r.choiceOptions;
                const picked = uc.selections[r.key] ?? [];
                return (
                  <li key={r.key} className="py-3">
                    <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                      <span className="num w-14 text-lg font-semibold text-accent">{rate(r.multiplier, program.kind)}</span>
                      <span className="min-w-0 flex-1 font-medium">{ruleTarget(r)}</span>
                      {res.state === "excluded" && <Badge tone="danger">Not counted: {res.reason}</Badge>}
                      {res.state === "unresolved" && <Badge tone="warn">Needs your input</Badge>}
                      {r.verification !== card.verification && <VerifyBadge verification={r.verification} />}
                    </div>
                    <div className="ml-[68px] space-y-0.5 text-[13px] text-muted">
                      {ruleCap(r) && <div>{ruleCap(r)}</div>}
                      {r.terms && <div>{r.terms}</div>}
                      {r.exclusions.length > 0 && <div>Excludes: {r.exclusions.map((e) => categoryLabel(e)).join(", ")}</div>}
                      {r.requiresActivation && r.kind !== "rotating" && <div>Requires activation with the issuer.</div>}
                    </div>
                    {needsPick && (
                      <form action={selectionAction} className="ml-[68px] mt-2 rounded-lg border border-line bg-surface-2 p-3">
                        <input type="hidden" name="id" value={uc.id} /><input type="hidden" name="ruleKey" value={r.key} /><Back href={back} />
                        <fieldset>
                          <legend className="text-[13px] font-medium">{r.kind === "choice" ? "Which category did you choose with the issuer?" : r.kind === "top_category" ? "Which category is usually your top one on this card?" : `Which categories earn the bonus in ${quarter}?`}</legend>
                          <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1.5">
                            {options.map((c) => (
                              <label key={c} className="flex items-center gap-1.5 text-sm"><input type={r.kind === "rotating" || r.selectCount > 1 ? "checkbox" : "radio"} name="categories" value={c} defaultChecked={picked.includes(c)} /> {categoryLabel(c)}</label>
                            ))}
                          </div>
                        </fieldset>
                        {r.kind === "rotating" && <label className="mt-2 flex items-center gap-2 text-sm"><input type="checkbox" name="confirmActivated" defaultChecked={uc.activations[r.key] === quarter} /> I activated this bonus with the issuer for {quarter}</label>}
                        <div className="mt-2 flex items-center gap-3"><Submit className="btn btn-secondary btn-sm">Save selection</Submit><span className="text-[12.5px] text-muted">{r.kind === "rotating" ? "Counted only for the quarter you confirm. You will be asked again next quarter." : "Until you set this, the bonus is not counted in recommendations."}</span></div>
                      </form>
                    )}
                  </li>
                );
              })}
            </ul>
          </Panel>

          <Panel title="Benefits and credits" actions={<Link className="link text-sm" href="/benefits">Track usage</Link>}>
            {benefits.length === 0 ? <p className="text-sm text-muted">No benefits on file for this card. You can add your own under Benefits.</p> : (
              <ul className="divide-y divide-line">
                {benefits.map((b) => (
                  <li key={b.key} className="flex flex-wrap items-baseline justify-between gap-2 py-2.5">
                    <div className="min-w-0">
                      <div className="font-medium">{b.name}</div>
                      <div className="text-[13px] text-muted">{[b.isOneTime ? "One time" : b.periodUnit ? `Every ${b.periodCount > 1 ? `${b.periodCount} ` : ""}${b.periodUnit === "half" ? "6 months" : b.periodUnit}${b.periodCount > 1 ? "s" : ""}, ${b.anchor === "anniversary" ? "from your card anniversary" : "calendar"}` : null, b.requiresEnrollment ? "enrollment required" : null, b.terms ?? b.description].filter(Boolean).join(" · ")}</div>
                    </div>
                    <div className="num font-semibold">{b.amountCents ? money0(b.amountCents) : ""}</div>
                  </li>
                ))}
              </ul>
            )}
          </Panel>

          <Panel title="Recent transactions" sub={txns.length ? `Latest ${txns.length} on file` : undefined}>
            {txns.length === 0 ? <p className="mb-4 text-sm text-muted">No transactions on file. They are optional: adding them improves cap tracking, bonus progress, and analytics.</p> : (
              <div className="mb-4 overflow-x-auto">
                <table className="tbl">
                  <thead><tr><th>Date</th><th>Merchant</th><th>Category</th><th className="text-right">Amount</th><th>Source</th><th><span className="sr-only">Actions</span></th></tr></thead>
                  <tbody>
                    {txns.map((t) => (
                      <tr key={t.id}>
                        <td className="whitespace-nowrap">{dateShort(t.postedOn)}</td><td>{t.merchant}</td><td className="text-muted">{categoryLabel(t.category)}</td><td className="num text-right">{money(t.amountCents)}</td><td><SourceBadge source={t.source} /></td>
                        <td className="text-right">{t.source === "manual" && <form action={deleteTxnAction}><input type="hidden" name="txnId" value={t.id} /><Back href={back} /><Submit className="link text-[13px]" pendingText="…">Delete</Submit></form>}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <details>
              <summary className="link cursor-pointer text-sm">Add a transaction manually</summary>
              <form action={addTxnAction} className="mt-3 grid gap-3 sm:grid-cols-5">
                <input type="hidden" name="id" value={uc.id} /><Back href={back} />
                <Field label="Date"><input type="date" name="postedOn" className="input" defaultValue={on} max={on} required /></Field>
                <Field label="Merchant" className="sm:col-span-2"><input name="merchant" className="input" required maxLength={80} /></Field>
                <Field label="Category"><select name="category" className="input">{CATEGORIES.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}</select></Field>
                <Field label="Amount ($)"><input name="amount" className="input" inputMode="decimal" required /></Field>
                <div className="sm:col-span-5"><Submit className="btn btn-secondary">Add transaction</Submit></div>
              </form>
            </details>
          </Panel>
        </div>

        <div className="space-y-6">
          <Panel title="Account">
            <div className="mb-3 flex items-center gap-3"><CardTile id={uc.catalogCardId} name={card.name} issuer={card.issuerName} network={card.network} last4={uc.last4} /><div className="text-sm text-muted">{manual ? (uc.snapshotUpdatedAt ? `Entered manually · updated ${ago(uc.snapshotUpdatedAt)}` : "No details entered yet") : `Last synced ${ago(uc.lastSyncedAt)}`}{uc.dataSource === "sandbox" && <div className="text-warn">Simulated sandbox data</div>}</div></div>
            {manual ? (
              <form action={snapshotAction} className="grid grid-cols-2 gap-3">
                <input type="hidden" name="id" value={uc.id} /><Back href={back} />
                <Field label="Balance ($)"><input name="balance" className="input" inputMode="decimal" defaultValue={cents(uc.balanceCents)} /></Field>
                <Field label="Credit limit ($)"><input name="creditLimit" className="input" inputMode="decimal" defaultValue={cents(uc.creditLimitCents)} /></Field>
                <Field label="Statement balance ($)"><input name="statementBalance" className="input" inputMode="decimal" defaultValue={cents(uc.statementBalanceCents)} /></Field>
                <Field label="Minimum payment ($)"><input name="minimumPayment" className="input" inputMode="decimal" defaultValue={cents(uc.minimumPaymentCents)} /></Field>
                <Field label="Due date"><input type="date" name="dueDate" className="input" defaultValue={uc.dueDate ?? ""} /></Field>
                <Field label="Autopay"><select name="autopay" className="input" defaultValue={uc.autopay}><option value="unknown">Not sure</option><option value="off">Off</option><option value="minimum">Minimum</option><option value="statement">Statement balance</option><option value="full">Full balance</option></select></Field>
                <Field label={`Reward balance (${program.kind === "cash" ? "cents" : program.unitLabel})`} className="col-span-2"><input name="rewardBalance" className="input" inputMode="numeric" defaultValue={uc.rewardBalance ?? ""} /></Field>
                <div className="col-span-2"><Submit className="btn btn-secondary">Save account details</Submit></div>
              </form>
            ) : (
              <>
                <dl className="grid grid-cols-2 gap-3 text-sm">
                  {[["Balance", money(uc.balanceCents)], ["Credit limit", money(uc.creditLimitCents)], ["Statement balance", money(uc.statementBalanceCents)], ["Minimum payment", money(uc.minimumPaymentCents)], ["Due date", dateShort(uc.dueDate)], ["Autopay", uc.autopay === "unknown" ? "—" : uc.autopay], ["Reward balance", num(uc.rewardBalance)]].map(([k, v]) => <div key={k}><dt className="text-[12px] text-muted">{k}</dt><dd className="num font-medium capitalize">{v}</dd></div>)}
                </dl>
                <p className="mt-3 text-[13px] text-muted">Values come from the connection and cannot be edited here. <Link className="link" href="/connections">Manage connection</Link></p>
              </>
            )}
          </Panel>

          <Panel title="Key dates">
            <dl className="space-y-2 text-sm">
              <div className="flex justify-between gap-3"><dt className="text-muted">Opened</dt><dd>{dateShort(uc.openedOn)}</dd></div>
              <div className="flex justify-between gap-3"><dt className="text-muted">Annual fee</dt><dd>{card.annualFeeCents == null ? "Not confirmed" : card.annualFeeCents ? `${money0(card.annualFeeCents)}${card.feeWaivedFirstYear ? " (waived year one)" : ""}` : "None"}</dd></div>
              <div className="flex justify-between gap-3"><dt className="text-muted">Annual fee renews</dt><dd className="text-right">{renewal ? <>{dateShort(renewal)} ({inDays(daysBetween(on, renewal))})<span className="block text-[12px] text-muted">{renewalSource}</span></> : <span className="text-muted">Unknown. Set it in Card details below.</span>}</dd></div>
              <div className="flex justify-between gap-3"><dt className="text-muted">Payment due</dt><dd>{uc.dueDate ? dateShort(uc.dueDate) : "—"}</dd></div>
              <div className="flex justify-between gap-3"><dt className="text-muted">Foreign transaction fee</dt><dd>{card.foreignTxFee == null ? "Not on file" : card.foreignTxFee ? "Yes" : "None"}</dd></div>
            </dl>
          </Panel>

          <Panel title="Welcome offer">
            {liveOffers.length === 0 && lapsedOffers.length === 0 && <p className="text-sm text-muted">No welcome offer on file. Welcome offers change often, so the starter catalog does not include them. Track yours under <Link className="link" href="/benefits#trackers">Benefits</Link>.</p>}
            {liveOffers.map((w, i) => <div key={i} className="text-sm"><div className="font-medium">{w.description}</div><div className="mt-1 flex flex-wrap gap-2"><VerifyBadge verification={w.verification} lastReviewed={w.lastReviewed} />{w.expiresOn && <Badge>Ends {dateShort(w.expiresOn)}</Badge>}</div><p className="mt-1 text-[13px] text-muted">As of the review date shown. Confirm the current offer with the issuer before applying.</p></div>)}
            {lapsedOffers.map((w, i) => <div key={i} className="text-sm text-muted line-through">{w.description} <Badge tone="danger">Expired {dateShort(w.expiresOn)}</Badge></div>)}
          </Panel>

          <Panel title="Card details">
            <form action={updateCardAction} className="space-y-3">
              <input type="hidden" name="id" value={uc.id} /><Back href={back} />
              <Field label="Nickname"><input name="nickname" className="input" defaultValue={uc.nickname ?? ""} maxLength={60} /></Field>
              <Field label="Last 4 digits" hint="Optional. Never the full number."><input name="last4" className="input" defaultValue={uc.last4 ?? ""} inputMode="numeric" pattern="\d{4}" maxLength={4} autoComplete="off" /></Field>
              <Field label="Date opened"><input type="date" name="openedOn" className="input" defaultValue={uc.openedOn ?? ""} /></Field>
              <Field label="Annual fee renews on" hint={uc.feeRenewsSource === "bank" ? "Found from your bank's annual fee charge. Change it if it looks wrong." : "Any past or upcoming renewal date. Repeats every year."}><input type="date" name="feeRenewsOn" className="input" defaultValue={uc.feeRenewsOn ?? ""} /></Field>
              <Field label="Date closed"><input type="date" name="closedOn" className="input" defaultValue={uc.closedOn ?? ""} /></Field>
              <Submit className="btn btn-secondary">Save details</Submit>
            </form>
          </Panel>

          <Panel title="Where these terms come from">
            {item.isCustom ? <p className="text-sm text-muted">You created this card. Its rates and fee are exactly what you entered.</p> : (
              <>
                <dl className="space-y-1.5 text-sm">
                  <div className="flex justify-between gap-3"><dt className="text-muted">Source</dt><dd>{card.sourceId}</dd></div>
                  <div className="flex justify-between gap-3"><dt className="text-muted">Last reviewed</dt><dd>{card.lastReviewed ? dateShort(card.lastReviewed) : "Never"}</dd></div>
                  <div className="flex justify-between gap-3"><dt className="text-muted">Catalog version</dt><dd>{revisions[0] ? `v${revisions[0].version} · ${dateShort(revisions[0].publishedAt.toISOString().slice(0, 10))}` : "—"}</dd></div>
                  {card.sourceUrl && <div className="flex justify-between gap-3"><dt className="text-muted">Reference</dt><dd className="truncate"><a className="link" href={card.sourceUrl} rel="noreferrer noopener" target="_blank">Issuer page</a></dd></div>}
                </dl>
                <details className="mt-3">
                  <summary className="link cursor-pointer text-sm">Report incorrect terms</summary>
                  <form action={correctionAction} className="mt-2 space-y-2">
                    <input type="hidden" name="catalogCardId" value={card.id} /><Back href={back} />
                    <label className="sr-only" htmlFor="note">What is wrong?</label>
                    <textarea id="note" name="note" className="input" rows={3} required minLength={10} maxLength={2000} placeholder="What is wrong, and where are the correct terms published?" />
                    <Submit className="btn btn-secondary btn-sm">Send to review</Submit>
                  </form>
                </details>
              </>
            )}
          </Panel>

          {!needsType && mergeForm && (
            <Panel title="Duplicate of a card you added by hand?">
              <p className="text-sm text-muted">Merge this synced card into it. That card keeps its open date, credits, and history, and starts syncing from your bank. This synced copy is removed.</p>
              {mergeForm}
            </Panel>
          )}

          <Panel title="Remove card">
            <p className="mb-3 text-sm text-muted">Removes this card and its offers, transactions, and benefit history from Stackwell. To keep the history, mark it inactive instead.</p>
            <form action={removeCardAction}><input type="hidden" name="id" value={uc.id} /><Submit className="btn btn-danger" confirm="Remove this card and all of its history? This cannot be undone.">Remove card</Submit></form>
          </Panel>
        </div>
      </div>
    </>
  );
}
