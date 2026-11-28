import "server-only";
import { InvokeCommand, LambdaClient } from "@aws-sdk/client-lambda";
import { GetCommand, PutCommand } from "@aws-sdk/lib-dynamodb";
import { ddb, TABLE } from "./aws";
import { getLang, getT } from "@/i18n/server";

/* 원클릭 설치(CloudFormation)로 세운 사이트: 배포 도우미 함수에게 업데이트·도메인 연결을 맡긴다.
   개발자용 Terraform 설치에는 DEPLOYER_FN이 없어서 이 기능이 나오지 않는다(터미널 명령으로 한다). */
export const DEPLOYER = process.env.DEPLOYER_FN ?? "";
export const RELEASE_BUCKET = process.env.WIPH_RELEASE_BUCKET ?? "";
export const isOneClick = () => !!DEPLOYER;
export const latestUrl = () => `https://${RELEASE_BUCKET}.s3.ap-northeast-2.amazonaws.com/latest.json`;
export const templateUrl = (v: string) => `https://${RELEASE_BUCKET}.s3.ap-northeast-2.amazonaws.com/releases/${v}/template.yaml`;

let client: LambdaClient | null = null;
const lambda = () => (client ??= new LambdaClient({ region: process.env.AWS_REGION }));

/** 기다려서 결과를 받는다(도메인 상태 확인 등, 몇 초) */
export async function callDeployer<T = Record<string, unknown>>(payload: Record<string, unknown>): Promise<T & { error?: string }> {
  const t = await getT("public");
  const r = await lambda().send(new InvokeCommand({ FunctionName: DEPLOYER, Payload: new TextEncoder().encode(JSON.stringify({ lang: await getLang(), ...payload })) }));
  if (r.FunctionError) throw new Error(t("deploy.theDeployHelperFailed"));
  return JSON.parse(new TextDecoder().decode(r.Payload ?? new Uint8Array())) as T & { error?: string };
}
/** 맡기고 바로 돌아온다(업데이트, 몇 분) */
export async function startDeployer(payload: Record<string, unknown>): Promise<void> {
  await lambda().send(new InvokeCommand({ FunctionName: DEPLOYER, InvocationType: "Event", Payload: new TextEncoder().encode(JSON.stringify({ lang: await getLang(), ...payload })) }));
}

export type DeployState = { state?: "queued" | "running" | "done" | "error"; version?: string; step?: string; error?: string | null; startedAt?: string; finishedAt?: string };
export async function deployState(): Promise<DeployState> {
  return ((await ddb().send(new GetCommand({ TableName: TABLE, Key: { PK: "SITE", SK: "DEPLOY" } }))).Item ?? {}) as DeployState;
}
export async function infraState(): Promise<{ version?: string; template?: number; stackId?: string; siteUrl?: string; defaultDomain?: string }> {
  return ((await ddb().send(new GetCommand({ TableName: TABLE, Key: { PK: "SITE", SK: "INFRA" } }))).Item ?? {}) as never;
}
export async function queueUpdate(version: string) {
  const t = await getT("public");
  await ddb().send(new PutCommand({ TableName: TABLE, Item: { PK: "SITE", SK: "DEPLOY", state: "queued", version, step: t("deploy.starting"), startedAt: new Date().toISOString() } }));
  await startDeployer({ action: "update", version });
}
/** AWS 콘솔에서 이 스택을 새 틀로 갱신하는 화면 */
export function stackUpdateLink(stackId: string, version: string) {
  return `https://ap-northeast-2.console.aws.amazon.com/cloudformation/home?region=ap-northeast-2#/stacks/update/template?stackId=${encodeURIComponent(stackId)}&templateURL=${encodeURIComponent(templateUrl(version))}`;
}
