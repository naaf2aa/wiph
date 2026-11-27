# 사이트 설정(개발자용 Terraform 설치)

원클릭 설치는 이 폴더를 쓰지 않아요(설정은 관리 화면에서 해요).

Terraform으로 설치할 때는 `sites/<사이트>/` 폴더 하나가 사이트 하나예요. `example/`을 복사해 내 사이트 폴더를 만들고 `site.config.json`을 고쳐요.

| 파일 | 내용 |
|---|---|
| `site.config.json` | 이름·주소·운영자·연락처·AWS 이름 앞머리(`infra.name`)·리전. 이름·운영자·연락처는 설치 뒤 관리 > 사이트에서도 바꿀 수 있어요 |
| `app.tfvars`(선택) | 사이트마다 다른 Terraform 값(`aws_profile` 등) |
| `skin/`(선택) | 이 사이트만 쓰는 React 스킨. 없으면 기본 스킨 |

`infra.workspace`: Terraform 작업 공간(비우면 폴더 이름). 사이트가 하나뿐이면 `"default"`로 둬요.

```
SITE=example scripts/deploy.sh build
SITE=example scripts/deploy.sh assets
TF_WORKSPACE=<작업 공간> terraform -chdir=infra/app apply app-example.tfplan
SITE=example scripts/deploy.sh finish
```
