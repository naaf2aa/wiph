// 배포 도우미(원클릭 설치용). 두 가지로 불린다.
// 1) CloudFormation 사용자 지정 리소스: Kind=secrets(서버 비밀값 만들기·유지), Kind=install(정적 파일 복사, 주소 설정, 설치 코드)
// 2) 사이트 서버가 직접 부름: update(새 버전으로 코드·정적 파일 교체), domain-*(도메인 인증서·연결), status
// 배포판 파일은 공개 배포판 버킷 releases/<버전>/ 에 있다(manifest.json, server.zip, image.zip, ai.zip, deployer.zip, assets/…).
import { createHash, randomBytes, randomInt } from "node:crypto";
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient, GetCommand, PutCommand, UpdateCommand } from "@aws-sdk/lib-dynamodb";
import { S3Client, CopyObjectCommand, GetObjectCommand, ListObjectsV2Command, DeleteObjectsCommand } from "@aws-sdk/client-s3";
import { LambdaClient, GetFunctionConfigurationCommand, UpdateFunctionConfigurationCommand, UpdateFunctionCodeCommand, waitUntilFunctionUpdatedV2 } from "@aws-sdk/client-lambda";
import { CloudFrontClient, CreateInvalidationCommand } from "@aws-sdk/client-cloudfront";
import { ACMClient, RequestCertificateCommand, DescribeCertificateCommand, DeleteCertificateCommand } from "@aws-sdk/client-acm";
import { SESv2Client, CreateEmailIdentityCommand, GetEmailIdentityCommand, GetAccountCommand, PutAccountDetailsCommand, PutAccountSuppressionAttributesCommand } from "@aws-sdk/client-sesv2";
import { CloudFormationClient, DescribeStackEventsCommand, DescribeStacksCommand, UpdateStackCommand } from "@aws-sdk/client-cloudformation";
/* 화면에 보이는 문구(사이트 언어). 웹이 부를 때 lang을 넘긴다(없으면 ko) */
const MSG = { ko: {"setupUsed": "이미 설치 코드로 관리자를 만들었어요. 관리자는 복구 코드로 들어올 수 있어요.", "badVersion": "버전 형식이 맞지 않아요.", "badDomain": "도메인 형식이 맞지 않아요(예: blog.example.com).", "rolledBack": "스택 갱신이 되돌려졌어요.", "needDomainFirst": "먼저 도메인을 넣어 인증서를 요청해 주세요.", "certPending": "인증서가 아직 발급되지 않았어요. DNS 레코드를 넣고 몇 분 기다려 주세요.", "needDomainMail": "먼저 관리 > 사이트에서 도메인을 연결해 주세요. 메일은 내 도메인 이름으로 보내요.", "badEmail": "연락받을 메일 주소를 확인해 주세요.", "unknown": "알 수 없는 요청이에요."}, en: {"setupUsed": "The admin was already created with the setup code. The admin can sign in with a recovery code.", "badVersion": "The version format isn't valid.", "badDomain": "The domain format isn't valid (e.g. blog.example.com).", "rolledBack": "The stack update was rolled back.", "needDomainFirst": "Enter a domain and request a certificate first.", "certPending": "The certificate hasn't been issued yet. Add the DNS records and wait a few minutes.", "needDomainMail": "Connect a domain in Admin > Site first. Mail is sent from your own domain.", "badEmail": "Please check the contact email address.", "unknown": "Unknown request."}, zh: {"setupUsed": "已经用安装码创建了管理员。管理员可以用恢复码登录。", "badVersion": "版本格式不正确。", "badDomain": "域名格式不正确(例如 blog.example.com)。", "rolledBack": "堆栈更新已回滚。", "needDomainFirst": "请先填写域名并申请证书。", "certPending": "证书尚未签发。请添加 DNS 记录后等待几分钟。", "needDomainMail": "请先在“管理 > 站点”中连接域名。邮件会以你的域名发送。", "badEmail": "请检查联系邮箱地址。", "unknown": "未知的请求。"}, ja: {"setupUsed": "設定コードで管理者はすでに作成されています。管理者は復旧コードでログインできます。", "badVersion": "バージョンの形式が正しくありません。", "badDomain": "ドメインの形式が正しくありません(例: blog.example.com)。", "rolledBack": "スタックの更新がロールバックされました。", "needDomainFirst": "先にドメインを入力して証明書をリクエストしてください。", "certPending": "証明書はまだ発行されていません。DNS レコードを追加して数分お待ちください。", "needDomainMail": "先に管理 > サイトでドメインを接続してください。メールはご自身のドメイン名で送信されます。", "badEmail": "連絡先メールアドレスを確認してください。", "unknown": "不明なリクエストです。"}, fr: {"setupUsed": "L'administrateur a déjà été créé avec le code d'installation. Il peut se connecter avec un code de récupération.", "badVersion": "Le format de version n'est pas valide.", "badDomain": "Le format du domaine n'est pas valide (ex. blog.example.com).", "rolledBack": "La mise à jour de la pile a été annulée.", "needDomainFirst": "Saisissez d'abord un domaine et demandez un certificat.", "certPending": "Le certificat n'est pas encore émis. Ajoutez les enregistrements DNS et patientez quelques minutes.", "needDomainMail": "Connectez d'abord un domaine dans Administration > Site. Les e-mails sont envoyés depuis votre domaine.", "badEmail": "Vérifiez l'adresse e-mail de contact.", "unknown": "Demande inconnue."}, es: {"setupUsed": "El administrador ya se creó con el código de instalación. Puede iniciar sesión con un código de recuperación.", "badVersion": "El formato de la versión no es válido.", "badDomain": "El formato del dominio no es válido (p. ej. blog.example.com).", "rolledBack": "Se revirtió la actualización de la pila.", "needDomainFirst": "Primero introduce un dominio y solicita un certificado.", "certPending": "El certificado aún no se ha emitido. Añade los registros DNS y espera unos minutos.", "needDomainMail": "Primero conecta un dominio en Administración > Sitio. El correo se envía desde tu dominio.", "badEmail": "Revisa la dirección de correo de contacto.", "unknown": "Solicitud desconocida."} };
const STEP = { ko: {"assets": "정적 파일 올리는 중", "functions": "사진·AI 함수 바꾸는 중", "server": "사이트 서버 바꾸는 중", "done": "끝"}, en: {"assets": "Uploading static files", "functions": "Updating the photo and AI functions", "server": "Updating the site server", "done": "Done"}, zh: {"assets": "正在上传静态文件", "functions": "正在更新图片和 AI 函数", "server": "正在更新站点服务器", "done": "完成"}, ja: {"assets": "静的ファイルをアップロード中", "functions": "写真・AI 関数を更新中", "server": "サイトサーバーを更新中", "done": "完了"}, fr: {"assets": "Envoi des fichiers statiques", "functions": "Mise à jour des fonctions photo et IA", "server": "Mise à jour du serveur du site", "done": "Terminé"}, es: {"assets": "Subiendo archivos estáticos", "functions": "Actualizando las funciones de fotos e IA", "server": "Actualizando el servidor del sitio", "done": "Listo"} };
let LANG = "ko";
const msg = (k) => (MSG[LANG] ?? MSG.ko)[k];
const step = (k) => ({ step: (STEP[LANG] ?? STEP.ko)[k], stepId: k });


const E = process.env;
const region = E.AWS_REGION;
const ddb = DynamoDBDocumentClient.from(new DynamoDBClient({ region }), { marshallOptions: { removeUndefinedValues: true } });
const s3 = new S3Client({ region });
const lambda = new LambdaClient({ region });
const cf = new CloudFrontClient({ region: "us-east-1" });
const acm = new ACMClient({ region: "us-east-1" }); // CloudFront 인증서는 us-east-1에만
const cfn = new CloudFormationClient({ region });
const ses = new SESv2Client({ region });

const get = async (SK) => (await ddb.send(new GetCommand({ TableName: E.TABLE_NAME, Key: { PK: "SITE", SK } }))).Item;
const put = (SK, item) => ddb.send(new PutCommand({ TableName: E.TABLE_NAME, Item: { PK: "SITE", SK, ...item } }));
const rand = (n = 40) => randomBytes(n).toString("base64url").slice(0, n);
const json = async (Bucket, Key) => JSON.parse(await (await s3.send(new GetObjectCommand({ Bucket, Key }))).Body.transformToString());

/* ───────── CloudFormation 응답 ───────── */
async function respond(ev, status, data = {}, reason = "", noEcho = false) {
  const body = JSON.stringify({ Status: status, Reason: (reason || "자세한 내용은 CloudWatch 로그를 봐 주세요").slice(0, 900), PhysicalResourceId: ev.PhysicalResourceId || `${ev.LogicalResourceId}-${ev.StackId.split("/").pop()}`, StackId: ev.StackId, RequestId: ev.RequestId, LogicalResourceId: ev.LogicalResourceId, NoEcho: noEcho, Data: data });
  await fetch(ev.ResponseURL, { method: "PUT", headers: { "content-type": "", "content-length": String(Buffer.byteLength(body)) }, body });
}

/* 서버 비밀값(CloudFront 확인 헤더, 예약 작업 키). 한 번 만들면 DB에 두고 다시 쓴다 */
async function secrets() {
  let it = await get("INFRA");
  if (!it?.originVerify) { it = { ...(it ?? {}), originVerify: rand(), cronKey: rand() }; await put("INFRA", it); }
  return { OriginVerify: it.originVerify, CronKey: it.cronKey };
}

/* 정적 파일: 배포판 버킷 → 사이트 버킷(서버끼리 복사, 내려받지 않는다) */
async function copyAssets(version) {
  const m = await json(E.RELEASE_BUCKET, `releases/${version}/manifest.json`);
  const files = m.files ?? [];
  let i = 0;
  const work = async () => {
    while (i < files.length) {
      const f = files[i++];
      await s3.send(new CopyObjectCommand({ Bucket: E.SITE_BUCKET, Key: f.key, CopySource: encodeURI(`${E.RELEASE_BUCKET}/releases/${version}/assets/${f.key}`), MetadataDirective: "REPLACE", CacheControl: f.cc, ContentType: f.ct }));
    }
  };
  await Promise.all(Array.from({ length: 24 }, work));
  return m;
}

/* 스택을 지울 때: 사이트 버킷(정적 파일·캐시, 다시 만들 수 있는 것)을 비워야 CloudFormation이 버킷을 지울 수 있다.
   글·사진이 있는 테이블과 사진 버킷은 남긴다(틀에서 Retain) */
async function emptySiteBucket() {
  let token;
  do {
    const l = await s3.send(new ListObjectsV2Command({ Bucket: E.SITE_BUCKET, ContinuationToken: token }));
    const keys = (l.Contents ?? []).map((o) => ({ Key: o.Key }));
    if (keys.length) await s3.send(new DeleteObjectsCommand({ Bucket: E.SITE_BUCKET, Delete: { Objects: keys, Quiet: true } }));
    token = l.IsTruncated ? l.NextContinuationToken : undefined;
  } while (token);
}

/* 서버 환경 변수 하나 바꾸기(나머지는 그대로) */
async function setEnv(fn, vars) {
  const c = await lambda.send(new GetFunctionConfigurationCommand({ FunctionName: fn }));
  const cur = c.Environment?.Variables ?? {};
  if (Object.entries(vars).every(([k, v]) => cur[k] === v)) return;
  await lambda.send(new UpdateFunctionConfigurationCommand({ FunctionName: fn, Environment: { Variables: { ...cur, ...vars } } }));
  await waitUntilFunctionUpdatedV2({ client: lambda, maxWaitTime: 120 }, { FunctionName: fn });
}

const invalidate = async (id) => cf.send(new CreateInvalidationCommand({ DistributionId: id ?? (await get("INFRA"))?.distributionId, InvalidationBatch: { CallerReference: `wiph-${Date.now()}`, Paths: { Quantity: 1, Items: ["/*"] } } }));
const ALPHA = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

/* 설치: 정적 파일, 주소(도메인이 없으면 CloudFront 기본 주소), 설치 코드(처음 한 번) */
async function install(ev) {
  const p = ev.ResourceProperties;
  await copyAssets(p.Version);
  const url = p.DomainName ? `https://${p.DomainName}` : `https://${p.DistributionDomain}`;
  await setEnv(E.SERVER_FN, { SITE_URL: url });
  const infra = (await get("INFRA")) ?? {};
  await put("INFRA", { ...infra, version: p.Version, template: Number(p.TemplateVersion), stackId: ev.StackId, siteUrl: url, defaultDomain: p.DistributionDomain, distributionId: p.DistributionId });
  let code = "(이미 만들었어요. 잃어버렸다면 설치 안내의 '설치 코드를 잃어버렸을 때'를 봐 주세요)";
  const setup = await get("SETUP");
  if (!setup?.codeHash) {
    const raw = Array.from({ length: 12 }, () => ALPHA[randomInt(ALPHA.length)]).join("");
    code = `${raw.slice(0, 4)}-${raw.slice(4, 8)}-${raw.slice(8)}`;
    await put("SETUP", { codeHash: createHash("sha256").update(raw).digest("base64url"), createdAt: new Date().toISOString() });
  }
  if (ev.RequestType === "Update") await invalidate(p.DistributionId);
  return { SetupCode: code, SiteUrl: url };
}

/* 설치 코드를 잃어버렸을 때(아직 아무도 관리자가 되지 않았으면): Lambda 콘솔에서 {"action":"setup-code"}로 테스트 실행 */
async function newSetupCode() {
  const setup = await get("SETUP");
  if (setup?.usedAt) return { error: msg("setupUsed") };
  const raw = Array.from({ length: 12 }, () => ALPHA[randomInt(ALPHA.length)]).join("");
  await put("SETUP", { codeHash: createHash("sha256").update(raw).digest("base64url"), createdAt: new Date().toISOString() });
  return { setupCode: `${raw.slice(0, 4)}-${raw.slice(4, 8)}-${raw.slice(8)}` };
}

/* ───────── 업데이트(관리 화면 버튼) ───────── */
async function progress(fields) { await ddb.send(new UpdateCommand({ TableName: E.TABLE_NAME, Key: { PK: "SITE", SK: "DEPLOY" }, UpdateExpression: "SET " + Object.keys(fields).map((k, i) => `#k${i} = :v${i}`).join(", "), ExpressionAttributeNames: Object.fromEntries(Object.keys(fields).map((k, i) => [`#k${i}`, k])), ExpressionAttributeValues: Object.fromEntries(Object.values(fields).map((v, i) => [`:v${i}`, v])) })); }
async function code(fn, key) {
  await lambda.send(new UpdateFunctionCodeCommand({ FunctionName: fn, S3Bucket: E.RELEASE_BUCKET, S3Key: key }));
  await waitUntilFunctionUpdatedV2({ client: lambda, maxWaitTime: 300 }, { FunctionName: fn });
}
async function update(version, self) {
  if (!/^\d+\.\d+\.\d+$/.test(version)) throw new Error(msg("badVersion"));
  const infra = (await get("INFRA")) ?? {};
  const m = await json(E.RELEASE_BUCKET, `releases/${version}/manifest.json`);
  if (Number(m.template) > Number(infra.template ?? 0)) throw new Error(`이 버전은 설치 틀(템플릿 ${m.template}판)도 바뀌어요. AWS 콘솔에서 스택 업데이트로 올려 주세요.`);
  await progress({ state: "running", version, ...step("assets"), startedAt: new Date().toISOString(), error: null });
  await copyAssets(version);
  await progress(step("functions"));
  await code(E.IMAGE_FN, `releases/${version}/image.zip`);
  await code(E.AI_FN, `releases/${version}/ai.zip`);
  await progress(step("server"));
  await code(E.SERVER_FN, `releases/${version}/server.zip`);
  await invalidate();
  await put("INFRA", { ...infra, version });
  await progress({ state: "done", ...step("done"), finishedAt: new Date().toISOString() });
  // 마지막에 자기 자신(다음 업데이트부터 새 코드)
  await lambda.send(new UpdateFunctionCodeCommand({ FunctionName: self, S3Bucket: E.RELEASE_BUCKET, S3Key: `releases/${version}/deployer.zip` })).catch((e) => console.error("self update", e));
}

/* ───────── 도메인 ───────── */
async function domainRequest(domain) {
  if (!/^(?=.{4,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(domain)) throw new Error(msg("badDomain"));
  const old = await get("DOMAIN");
  if (old?.pending && old.pending !== domain && old.certArn && old.certArn !== old.activeCert) await acm.send(new DeleteCertificateCommand({ CertificateArn: old.certArn })).catch(() => {});
  const r = await acm.send(new RequestCertificateCommand({ DomainName: domain, ValidationMethod: "DNS", IdempotencyToken: createHash("sha1").update(domain).digest("hex").slice(0, 32), Tags: [{ Key: "wiph", Value: "site" }] }));
  await put("DOMAIN", { ...(old ?? {}), pending: domain, certArn: r.CertificateArn, requestedAt: new Date().toISOString() });
  return domainStatus();
}
async function domainStatus() {
  const d = (await get("DOMAIN")) ?? {};
  const infra = (await get("INFRA")) ?? {};
  const out = { active: d.active ?? null, pending: d.pending ?? null, target: infra.defaultDomain ?? null, cert: null, records: [], stack: null };
  if (d.certArn && d.pending) {
    for (let i = 0; i < 6; i++) { // 확인용 레코드는 요청 뒤 몇 초 있어야 나온다
      const c = (await acm.send(new DescribeCertificateCommand({ CertificateArn: d.certArn }))).Certificate;
      out.cert = c.Status;
      out.records = (c.DomainValidationOptions ?? []).filter((o) => o.ResourceRecord).map((o) => ({ name: o.ResourceRecord.Name, type: o.ResourceRecord.Type, value: o.ResourceRecord.Value }));
      if (out.records.length || c.Status !== "PENDING_VALIDATION") break;
      await new Promise((ok) => setTimeout(ok, 2000));
    }
  }
  if (infra.stackId) {
    const s = (await cfn.send(new DescribeStacksCommand({ StackName: infra.stackId }))).Stacks?.[0];
    out.stack = s?.StackStatus ?? null;
    // 스택 갱신이 끝났고 매개변수가 새 도메인이면 연결 완료로 적는다
    const param = s?.Parameters?.find((p) => p.ParameterKey === "DomainName")?.ParameterValue;
    if (d.applying && s?.StackStatus === "UPDATE_COMPLETE" && param === d.applying) {
      await put("DOMAIN", { active: d.applying, activeCert: d.certArn, connectedAt: new Date().toISOString() });
      Object.assign(out, { active: d.applying, pending: null, cert: "ISSUED", records: [] });
    }
    // 갱신이 되돌려졌으면(권한·인증서 문제 등) 연결 중 표시를 풀고 첫 실패 이유를 보여 준다
    if (d.applying && /ROLLBACK_COMPLETE$|_FAILED$/.test(s?.StackStatus ?? "") && param !== d.applying) {
      const ev = (await cfn.send(new DescribeStackEventsCommand({ StackName: infra.stackId }))).StackEvents ?? [];
      const since = Date.parse(d.applyingAt ?? 0);
      const fail = ev.filter((e) => /FAILED/.test(e.ResourceStatus ?? "") && Date.parse(e.Timestamp) >= since).pop();
      await put("DOMAIN", { ...d, applying: null, lastError: fail ? `${fail.LogicalResourceId}: ${fail.ResourceStatusReason}`.slice(0, 400) : msg("rolledBack") });
      Object.assign(out, { lastError: fail ? `${fail.LogicalResourceId}: ${fail.ResourceStatusReason}`.slice(0, 400) : msg("rolledBack") });
      d.applying = null;
    }
    out.applying = d.applying && out.active !== d.applying ? d.applying : null;
    if (!out.lastError && d.lastError && !out.applying && !out.active) out.lastError = d.lastError;
  }
  return out;
}
/* 인증서가 나오면 스택 매개변수(DomainName, CertificateArn)를 바꿔 CloudFront와 서버 주소를 CloudFormation이 바꾸게 한다(틀은 그대로) */
async function domainApply() {
  const d = (await get("DOMAIN")) ?? {};
  const infra = (await get("INFRA")) ?? {};
  if (!d.pending || !d.certArn) throw new Error(msg("needDomainFirst"));
  const c = (await acm.send(new DescribeCertificateCommand({ CertificateArn: d.certArn }))).Certificate;
  if (c.Status !== "ISSUED") throw new Error(msg("certPending"));
  const stack = (await cfn.send(new DescribeStacksCommand({ StackName: infra.stackId }))).Stacks[0];
  const params = stack.Parameters.map((p) => p.ParameterKey === "DomainName" ? { ParameterKey: "DomainName", ParameterValue: d.pending } : p.ParameterKey === "CertificateArn" ? { ParameterKey: "CertificateArn", ParameterValue: d.certArn } : { ParameterKey: p.ParameterKey, UsePreviousValue: true });
  await cfn.send(new UpdateStackCommand({ StackName: infra.stackId, UsePreviousTemplate: true, Parameters: params, Capabilities: ["CAPABILITY_NAMED_IAM"] }));
  await put("DOMAIN", { ...d, applying: d.pending, applyingAt: new Date().toISOString(), lastError: null });
  return { ok: true };
}

/* ───────── 이메일 발송(SES): 도메인 인증 → 발송 승인 신청 ───────── */
async function mailDomain() {
  const d = (await get("DOMAIN")) ?? {};
  if (!d.active) throw new Error(msg("needDomainMail"));
  return d.active;
}
async function mailStatus() {
  const domain = (await get("DOMAIN"))?.active ?? null;
  const a = await ses.send(new GetAccountCommand({}));
  const out = { domain, production: !!a.ProductionAccessEnabled, review: a.Details?.ReviewDetails?.Status ?? null, reviewCase: a.Details?.ReviewDetails?.CaseId ?? null, quota: a.SendQuota?.Max24HourSend ?? null, identity: false, verified: false, dkim: null, records: [] };
  if (domain) {
    try {
      const i = await ses.send(new GetEmailIdentityCommand({ EmailIdentity: domain }));
      Object.assign(out, { identity: true, verified: !!i.VerifiedForSendingStatus, dkim: i.DkimAttributes?.Status ?? null, records: (i.DkimAttributes?.Tokens ?? []).map((t) => ({ name: `${t}._domainkey.${domain}`, type: "CNAME", value: `${t}.dkim.amazonses.com` })) });
    } catch (e) { if (e.name !== "NotFoundException") throw e; }
  }
  return out;
}
async function mailSetup() {
  const domain = await mailDomain();
  try { await ses.send(new CreateEmailIdentityCommand({ EmailIdentity: domain })); }
  catch (e) { if (e.name !== "AlreadyExistsException") throw e; }
  // 반송·스팸 신고가 난 주소는 다시 보내지 않는다(계정 평판 보호)
  await ses.send(new PutAccountSuppressionAttributesCommand({ SuppressedReasons: ["BOUNCE", "COMPLAINT"] })).catch((e) => console.error("suppression", e));
  return mailStatus();
}
async function mailRequest(ev) {
  const domain = await mailDomain();
  const email = String(ev.email ?? "").trim(), volume = Math.max(1, Math.min(10000, Number(ev.volume) || 50));
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error(msg("badEmail"));
  const desc = [
    `This is a personal blog at https://${domain} (self-hosted on our own AWS account).`,
    "We only send two kinds of email from this domain:",
    "1) A double opt-in confirmation email when a visitor enters their address in the subscribe form on a post. Nothing else is sent until they click the confirmation link.",
    "2) A notification email when a new blog post is published, only to confirmed subscribers.",
    "Every email includes a one-click unsubscribe link (RFC 8058 List-Unsubscribe header) and an unsubscribe link in the footer. Unconfirmed addresses are deleted after 3 days.",
    "Bounces and complaints are handled by the SES account-level suppression list (BOUNCE, COMPLAINT), so we never resend to those addresses.",
    "We do not buy, rent or import email lists.",
    `Expected volume: about ${volume} emails per day at most.`,
  ].join("\n");
  await ses.send(new PutAccountDetailsCommand({ MailType: "MARKETING", WebsiteURL: `https://${domain}`, ContactLanguage: "EN", UseCaseDescription: desc, AdditionalContactEmailAddresses: [email], ProductionAccessEnabled: true }));
  return mailStatus();
}

/* ───────── 들어온 요청 나누기 ───────── */
export async function handler(ev, ctx) {
  if (ev.RequestType) {
    try {
      if (ev.RequestType === "Delete") {
        if (ev.ResourceProperties?.Kind === "install") await emptySiteBucket().catch((e) => console.error("empty site bucket", e));
        return respond(ev, "SUCCESS");
      }
      const kind = ev.ResourceProperties?.Kind;
      const data = kind === "secrets" ? await secrets() : kind === "install" ? await install(ev) : {};
      return respond(ev, "SUCCESS", data, "", kind === "secrets");
    } catch (e) {
      console.error(e);
      return respond(ev, "FAILED", {}, e.message);
    }
  }
  LANG = typeof ev.lang === "string" ? ev.lang : "ko";
  try {
    switch (ev.action) {
      case "update": await update(String(ev.version), ctx.functionName); return { ok: true };
      case "domain-request": return await domainRequest(String(ev.domain ?? "").trim().toLowerCase());
      case "domain-status": return await domainStatus();
      case "setup-code": return await newSetupCode();
      case "mail-status": return await mailStatus();
      case "mail-setup": return await mailSetup();
      case "mail-request": return await mailRequest(ev);
      case "domain-apply": return await domainApply();
      default: return { error: msg("unknown") };
    }
  } catch (e) {
    console.error(e);
    if (ev.action === "update") await progress({ state: "error", error: e.message, finishedAt: new Date().toISOString() }).catch(() => {});
    return { error: e.message };
  }
}
