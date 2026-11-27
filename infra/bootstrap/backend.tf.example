# 상태 버킷을 만든 뒤 이 파일 이름을 backend.tf로 바꾸고 `terraform init -migrate-state`를 실행한다.
terraform {
  backend "s3" {
    # bucket·region·profile은 backend.hcl에서 받는다(terraform init -backend-config=backend.hcl)
    key          = "bootstrap/terraform.tfstate"
    encrypt      = true
    use_lockfile = true
  }
}
