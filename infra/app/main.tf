# 블로그 앱 스택: CloudFront → (정적 파일) S3 / (나머지) Lambda 함수 URL(Next.js, OpenNext), DynamoDB.
# 배포 순서는 scripts/deploy.sh 참고: 빌드 → S3 동기화 → apply(사용자) → CloudFront 무효화.

terraform {
  required_version = ">= 1.10"
  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 6.0"
    }
    archive = {
      source  = "hashicorp/archive"
      version = "~> 2.7"
    }
    random = {
      source  = "hashicorp/random"
      version = "~> 3.6"
    }
  }
  # 상태 버킷·리전·프로필은 설치마다 다르고 계정 번호가 들어가서 저장소에 두지 않는다.
  # terraform init -backend-config=backend.hcl (backend.hcl.example 참고, bootstrap 출력 state_bucket)
  backend "s3" {
    key          = "app/terraform.tfstate"
    encrypt      = true
    use_lockfile = true
  }
}

# 설치마다 다른 값(저장소에 두지 않음): local.auto.tfvars (local.auto.tfvars.example 참고)
variable "aws_profile" {
  description = "AWS CLI 프로필 이름"
  type        = string
  default     = null
}

variable "allowed_account_ids" {
  description = "실수로 다른 계정에 배포하지 않게 막는 계정 번호 목록(선택)"
  type        = list(string)
  default     = null
}

data "aws_caller_identity" "current" {}

locals {
  # 사이트 정보(이름·도메인 등)는 sites/<사이트>/site.config.json에서 읽는다(scripts/deploy.sh가 -var site=로 넘긴다).
  # 사이트마다 Terraform 작업 공간이 따로다: infra.workspace가 있으면 그 이름, 없으면 사이트 이름.
  site_file  = "${path.module}/../../sites/${var.site}/site.config.json"
  site       = jsondecode(file(local.site_file))
  workspace  = try(local.site.infra.workspace, var.site)
  zone_name  = var.dns_zone != "" ? var.dns_zone : local.site.domain
  account_id = data.aws_caller_identity.current.account_id
  region     = local.site.infra.region
  name       = local.site.infra.name
  domain     = local.site.domain
  www_domain = "www.${local.site.domain}" # 본 주소로 301 이동
  web_dir    = "${path.module}/../../web/.open-next"
  tags = {
    Project   = local.site.infra.name
    ManagedBy = "terraform"
    Stack     = "app"
  }
}

provider "aws" {
  region              = local.region
  profile             = var.aws_profile
  allowed_account_ids = var.allowed_account_ids
  default_tags { tags = local.tags }
}

# CloudFront 인증서는 us-east-1에만 만들 수 있다.
provider "aws" {
  alias               = "use1"
  region              = "us-east-1"
  profile             = var.aws_profile
  allowed_account_ids = var.allowed_account_ids
  default_tags { tags = local.tags }
}

data "aws_route53_zone" "quest" {
  name = local.zone_name
}

variable "site" {
  type        = string
  description = "배포할 사이트(sites/<이름>). scripts/deploy.sh가 SITE 값으로 넘긴다"
}

variable "dns_zone" {
  type        = string
  default     = ""
  description = "Route 53 호스팅 영역 이름. 비우면 사이트 도메인. 하위 도메인(test.example.com)에 세울 때 상위 도메인(example.com)"
}
variable "manage_account_settings" {
  type        = bool
  default     = true
  description = "계정에 하나뿐인 설정(SES 반송 차단 목록)을 이 스택이 관리할지. 같은 계정에 사이트를 둘 이상 세우면 하나만 true"
}
variable "landing_path" {
  type        = string
  default     = ""
  description = "제품 소개 페이지(landing/)를 내줄 경로(예: wiph → /wiph/). 비우면 없음. 파일은 SITE=<사이트> scripts/deploy.sh landing으로 S3 _assets/<경로>/에 올린다"
}

data "aws_cloudfront_cache_policy" "optimized" {
  name = "Managed-CachingOptimized"
}

data "aws_cloudfront_cache_policy" "disabled" {
  name = "Managed-CachingDisabled"
}

data "aws_cloudfront_origin_request_policy" "all_viewer_except_host" {
  name = "Managed-AllViewerExceptHostHeader"
}

resource "random_password" "cron_key" {
  length  = 40
  special = false
}

resource "random_password" "origin_verify" {
  length  = 40
  special = false
}

# ───────── 데이터 ─────────
# 단일 테이블(CRM과 같은 방식). 키 설계는 2단계에서 docs/data-model.md로 정리한다.
resource "aws_dynamodb_table" "main" {
  name                        = local.name
  billing_mode                = "PAY_PER_REQUEST"
  hash_key                    = "PK"
  range_key                   = "SK"
  deletion_protection_enabled = true
  # AI 글쓰기 작업(AIJOB#) 항목이 들어오면 AI Lambda를 깨우는 데 쓴다(새 값만)
  stream_enabled   = true
  stream_view_type = "NEW_IMAGE"

  attribute {
    name = "PK"
    type = "S"
  }
  attribute {
    name = "SK"
    type = "S"
  }
  attribute {
    name = "GSI1PK"
    type = "S"
  }
  attribute {
    name = "GSI1SK"
    type = "S"
  }

  global_secondary_index {
    name            = "GSI1"
    projection_type = "ALL"
    key_schema {
      attribute_name = "GSI1PK"
      key_type       = "HASH"
    }
    key_schema {
      attribute_name = "GSI1SK"
      key_type       = "RANGE"
    }
  }

  point_in_time_recovery {
    enabled = true
  }

  # 세션, 로그인 시도 기록 등은 ttl(초 단위 epoch)이 지나면 자동으로 지워진다.
  ttl {
    attribute_name = "ttl"
    enabled        = true
  }

  server_side_encryption {
    enabled = true
  }
}

# ───────── 비밀값 ─────────
# OTP 비밀키를 암호화하는 키(월 $1). 서버 함수만 암호화·복호화할 수 있다.
resource "aws_kms_key" "secrets" {
  description             = "${local.name}: OTP secrets"
  deletion_window_in_days = 30
  enable_key_rotation     = true
}

resource "aws_kms_alias" "secrets" {
  name          = "alias/${local.name}-secrets"
  target_key_id = aws_kms_key.secrets.key_id
}

# 카카오·네이버 로그인(선택): 클라이언트 ID(공개 값)는 local.auto.tfvars에, 시크릿은 SSM
# /<이름>/kakao/client-secret, /<이름>/naver/client-secret(SecureString)에 넣는다(docs/install.md).
variable "kakao_client_id" {
  type    = string
  default = null
}

variable "naver_client_id" {
  type    = string
  default = null
}

# Google OAuth 클라이언트 ID(공개 값)와 보안 비밀번호는 사용자가 SSM에 직접 넣었다(docs/infra.md).
data "aws_ssm_parameter" "google_client_id" {
  name = "/${local.name}/google/client-id"
}

# ───────── 정적 파일과 Next.js 캐시 버킷 ─────────
# _assets/ : CloudFront가 읽는다(_next/*, BUILD_ID). _cache/ : 서버 함수가 읽고 쓴다(증분 캐시).
resource "aws_s3_bucket" "site" {
  bucket = "${local.name}-site-${local.account_id}"
}

resource "aws_s3_bucket_ownership_controls" "site" {
  bucket = aws_s3_bucket.site.id
  rule {
    object_ownership = "BucketOwnerEnforced"
  }
}

resource "aws_s3_bucket_public_access_block" "site" {
  bucket                  = aws_s3_bucket.site.id
  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

resource "aws_s3_bucket_server_side_encryption_configuration" "site" {
  bucket = aws_s3_bucket.site.id
  rule {
    apply_server_side_encryption_by_default {
      sse_algorithm = "AES256"
    }
  }
}

resource "aws_cloudfront_origin_access_control" "site" {
  name                              = "${local.name}-site"
  origin_access_control_origin_type = "s3"
  signing_behavior                  = "always"
  signing_protocol                  = "sigv4"
}

resource "aws_s3_bucket_policy" "site" {
  bucket = aws_s3_bucket.site.id
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Sid       = "CloudFrontReadAssets"
        Effect    = "Allow"
        Principal = { Service = "cloudfront.amazonaws.com" }
        Action    = "s3:GetObject"
        Resource  = "${aws_s3_bucket.site.arn}/_assets/*"
        Condition = { StringEquals = { "AWS:SourceArn" = aws_cloudfront_distribution.site.arn } }
      },
      {
        Sid       = "DenyInsecureTransport"
        Effect    = "Deny"
        Principal = "*"
        Action    = "s3:*"
        Resource  = [aws_s3_bucket.site.arn, "${aws_s3_bucket.site.arn}/*"]
        Condition = { Bool = { "aws:SecureTransport" = "false" } }
      },
    ]
  })
  depends_on = [aws_s3_bucket_public_access_block.site]
}

# ───────── 서버 함수(Next.js) ─────────
data "archive_file" "server" {
  type        = "zip"
  source_dir  = "${local.web_dir}/server-functions/default"
  output_path = "${path.module}/.build/server.zip"
}

resource "aws_iam_role" "server" {
  name = "${local.name}-server"
  assume_role_policy = jsonencode({
    Version   = "2012-10-17"
    Statement = [{ Effect = "Allow", Principal = { Service = "lambda.amazonaws.com" }, Action = "sts:AssumeRole" }]
  })
}

resource "aws_iam_role_policy" "server" {
  role = aws_iam_role.server.id
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Effect   = "Allow"
        Action   = ["logs:CreateLogStream", "logs:PutLogEvents"]
        Resource = "${aws_cloudwatch_log_group.server.arn}:*"
      },
      {
        Effect   = "Allow"
        Action   = ["s3:GetObject", "s3:PutObject", "s3:DeleteObject"]
        Resource = "${aws_s3_bucket.site.arn}/_cache/*"
      },
      {
        Effect    = "Allow"
        Action    = "s3:ListBucket"
        Resource  = aws_s3_bucket.site.arn
        Condition = { StringLike = { "s3:prefix" = ["_cache/*"] } }
      },
      {
        Effect = "Allow"
        Action = [
          "dynamodb:GetItem", "dynamodb:PutItem", "dynamodb:UpdateItem", "dynamodb:DeleteItem",
          "dynamodb:Query", "dynamodb:BatchGetItem", "dynamodb:BatchWriteItem", "dynamodb:TransactWriteItems",
          "dynamodb:Scan", # 관리 화면의 백업 내보내기(관리자만)
        ]
        Resource = [aws_dynamodb_table.main.arn, "${aws_dynamodb_table.main.arn}/index/*"]
      },
      {
        # 브라우저 업로드용 서명(원본 사진, 첨부 파일). 서명한 주소로 쓰는 권한은 이 역할의 권한을 따른다.
        Effect   = "Allow"
        Action   = ["s3:PutObject"]
        Resource = ["${aws_s3_bucket.media.arn}/originals/*", "${aws_s3_bucket.media.arn}/web/files/*"]
      },
      {
        # 백업 내보내기·복원(관리자만). backup/ 아래 파일은 7일 뒤 지운다(수명 주기 규칙)
        Effect   = "Allow"
        Action   = ["s3:GetObject", "s3:PutObject", "s3:DeleteObject"]
        Resource = "${aws_s3_bucket.media.arn}/backup/*"
      },
      {
        # 볼트 내보내기
        Effect   = "Allow"
        Action   = ["s3:GetObject", "s3:PutObject", "s3:DeleteObject"]
        Resource = "${aws_s3_bucket.media.arn}/export/*"
      },
      {
        # AI로 작성: 자료(글·코드·메모) 본문
        Effect   = "Allow"
        Action   = ["s3:GetObject", "s3:PutObject", "s3:DeleteObject"]
        Resource = "${aws_s3_bucket.media.arn}/work/*"
      },
      {
        # 템플릿 스킨: 올린 zip(skins/incoming/)과 풀어 둔 템플릿·CSS·그림(skins/<id>/<버전>/). 관리자만 올린다
        Effect   = "Allow"
        Action   = ["s3:GetObject", "s3:PutObject", "s3:DeleteObject"]
        Resource = "${aws_s3_bucket.media.arn}/skins/*"
      },
      {
        # 템플릿 스킨: 오래된 판(남기는 4개 밖)과 지운 스킨의 파일 목록 읽기
        Effect    = "Allow"
        Action    = "s3:ListBucket"
        Resource  = aws_s3_bucket.media.arn
        Condition = { StringLike = { "s3:prefix" = ["skins/*"] } }
      },
      {
        Effect   = "Allow"
        Action   = ["ssm:GetParameter"]
        Resource = "arn:aws:ssm:${local.region}:${local.account_id}:parameter/${local.name}/*"
      },
      {
        # SSM SecureString(기본 aws/ssm 키) 복호화
        Effect    = "Allow"
        Action    = ["kms:Decrypt"]
        Resource  = "*"
        Condition = { StringEquals = { "kms:ViaService" = "ssm.${local.region}.amazonaws.com" } }
      },
      {
        Effect   = "Allow"
        Action   = ["kms:Encrypt", "kms:Decrypt"]
        Resource = aws_kms_key.secrets.arn
      },
      {
        # 이메일 구독: 이 도메인 이름으로만 보낸다
        Effect   = "Allow"
        Action   = ["ses:SendEmail"]
        Resource = aws_sesv2_email_identity.domain.arn
      },
      {
        # 관리 > 구독 화면의 발송 상태(승인 여부, 도메인 인증)
        Effect   = "Allow"
        Action   = ["ses:GetAccount", "ses:GetEmailIdentity"]
        Resource = "*"
      },
    ]
  })
}

resource "aws_cloudwatch_log_group" "server" {
  name              = "/aws/lambda/${local.name}-server"
  retention_in_days = 90 # 개인정보처리방침: 접속 기록 3개월 보관
}

resource "aws_lambda_function" "server" {
  function_name    = "${local.name}-server"
  role             = aws_iam_role.server.arn
  runtime          = "nodejs22.x"
  architectures    = ["arm64"]
  handler          = "index.handler"
  filename         = data.archive_file.server.output_path
  source_code_hash = data.archive_file.server.output_base64sha256
  memory_size      = 1024
  timeout          = 29 # CloudFront 오리진 응답 제한(30초)보다 짧게. 콜드 스타트 여유

  logging_config {
    log_format = "Text"
    log_group  = aws_cloudwatch_log_group.server.name
  }

  environment {
    # 카카오·네이버는 클라이언트 ID를 넣었을 때만 환경 변수를 둔다(없으면 로그인 버튼이 나오지 않는다)
    variables = merge({
      ORIGIN_VERIFY           = random_password.origin_verify.result
      CACHE_BUCKET_NAME       = aws_s3_bucket.site.bucket
      CACHE_BUCKET_KEY_PREFIX = "_cache"
      CACHE_BUCKET_REGION     = local.region
      TABLE_NAME              = aws_dynamodb_table.main.name
      SITE_URL                = "https://${local.domain}"
      GOOGLE_CLIENT_ID        = data.aws_ssm_parameter.google_client_id.value
      GOOGLE_SECRET_PARAM     = "/${local.name}/google/client-secret"
      ADMIN_EMAILS_PARAM      = "/${local.name}/admin-emails"
      OTP_KMS_KEY_ID          = aws_kms_key.secrets.arn
      MEDIA_BUCKET            = aws_s3_bucket.media.bucket
      CRON_KEY                = random_password.cron_key.result
      },
      var.kakao_client_id == null ? {} : { KAKAO_CLIENT_ID = var.kakao_client_id, KAKAO_SECRET_PARAM = "/${local.name}/kakao/client-secret" },
      var.naver_client_id == null ? {} : { NAVER_CLIENT_ID = var.naver_client_id, NAVER_SECRET_PARAM = "/${local.name}/naver/client-secret" },
    )
  }
}

# 함수 URL은 누구나 부를 수 있지만, 서버(src/proxy.ts)가 X-Origin-Verify 값을 확인해 CloudFront 밖의 요청은 403으로 막는다.
# (CloudFront OAC로 막으면 POST 본문마다 브라우저가 해시를 계산해 보내야 해서 폼과 서버 액션이 깨진다.)
resource "aws_lambda_function_url" "server" {
  function_name      = aws_lambda_function.server.function_name
  authorization_type = "NONE"
  invoke_mode        = "RESPONSE_STREAM"
}

# 공개 함수 URL에는 두 권한이 모두 필요하다(2025년 10월부터 InvokeFunction도 요구).
resource "aws_lambda_permission" "url_public" {
  statement_id           = "FunctionUrlPublic"
  action                 = "lambda:InvokeFunctionUrl"
  function_name          = aws_lambda_function.server.function_name
  principal              = "*"
  function_url_auth_type = "NONE"
}

resource "aws_lambda_permission" "url_invoke" {
  statement_id             = "FunctionUrlInvoke"
  action                   = "lambda:InvokeFunction"
  function_name            = aws_lambda_function.server.function_name
  principal                = "*"
  invoked_via_function_url = true
}

# ───────── 인증서 ─────────
resource "aws_acm_certificate" "site" {
  provider                  = aws.use1
  domain_name               = local.domain
  subject_alternative_names = [local.www_domain]
  validation_method         = "DNS"
  lifecycle {
    create_before_destroy = true
  }
}

resource "aws_route53_record" "certificate" {
  for_each = { for o in aws_acm_certificate.site.domain_validation_options : o.domain_name => o }
  zone_id  = data.aws_route53_zone.quest.zone_id
  name     = each.value.resource_record_name
  type     = each.value.resource_record_type
  records  = [each.value.resource_record_value]
  ttl      = 300
}

resource "aws_acm_certificate_validation" "site" {
  provider                = aws.use1
  certificate_arn         = aws_acm_certificate.site.arn
  validation_record_fqdns = [for r in aws_route53_record.certificate : r.fqdn]
}

# ───────── CloudFront ─────────
# Next.js가 원래 주소를 알 수 있게 Host를 x-forwarded-host로 넘긴다(함수 URL로 갈 때 Host가 바뀌기 때문).
resource "aws_cloudfront_function" "forwarded_host" {
  name    = "${local.name}-forwarded-host"
  runtime = "cloudfront-js-2.0"
  publish = true
  code    = <<-EOT
    function handler(event) {
      var request = event.request;
      var host = request.headers.host.value;
      // www는 본 주소로 영구 이동
      if (host !== '${local.domain}') {
        var qs = Object.keys(request.querystring).map(function (k) {
          var q = request.querystring[k];
          var vals = q.multiValue ? q.multiValue.map(function (m) { return m.value; }) : [q.value];
          return vals.map(function (v) { return k + (v === '' ? '' : '=' + v); }).join('&'); // CloudFront가 주는 값은 이미 인코딩돼 있다
        }).join('&');
        return { statusCode: 301, statusDescription: 'Moved Permanently', headers: { location: { value: 'https://${local.domain}' + request.uri + (qs ? '?' + qs : '') }, 'cache-control': { value: 'public, max-age=86400' } } };
      }
      request.headers['x-forwarded-host'] = { value: host };
      return request;
    }
  EOT
}

# 소개 페이지 주소 정리: www는 본 주소로, /wiph는 /wiph/로, 폴더 주소는 index.html로(S3는 기본 문서가 없다)
resource "aws_cloudfront_function" "landing" {
  count   = var.landing_path == "" ? 0 : 1
  name    = "${local.name}-landing"
  runtime = "cloudfront-js-2.0"
  publish = true
  code    = <<-EOT
    function handler(event) {
      var request = event.request;
      var host = request.headers.host.value;
      var base = '/${var.landing_path}';
      if (host !== '${local.domain}' || request.uri === base) {
        var uri = request.uri === base ? base + '/' : request.uri;
        return { statusCode: 301, statusDescription: 'Moved Permanently', headers: { location: { value: 'https://${local.domain}' + uri }, 'cache-control': { value: 'public, max-age=86400' } } };
      }
      if (request.uri.endsWith('/')) request.uri += 'index.html';
      return request;
    }
  EOT
}

resource "aws_cloudfront_response_headers_policy" "site" {
  name = "${local.name}-headers"
  security_headers_config {
    content_type_options {
      override = true
    }
    frame_options {
      frame_option = "DENY"
      override     = true
    }
    referrer_policy {
      referrer_policy = "strict-origin-when-cross-origin"
      override        = true
    }
    strict_transport_security {
      access_control_max_age_sec = 31536000
      include_subdomains         = false
      override                   = true
    }
    # CSP는 Next.js 인라인 스크립트에 nonce를 붙이는 작업과 함께 2단계 이후에 넣는다.
  }
}

resource "aws_cloudfront_distribution" "site" {
  enabled         = true
  is_ipv6_enabled = true
  comment         = "${local.name} site"
  aliases         = [local.domain, local.www_domain]
  price_class     = "PriceClass_200"
  http_version    = "http2and3"

  origin {
    origin_id                = "s3"
    domain_name              = aws_s3_bucket.site.bucket_regional_domain_name
    origin_path              = "/_assets"
    origin_access_control_id = aws_cloudfront_origin_access_control.site.id
  }

  origin {
    origin_id                = "media"
    domain_name              = aws_s3_bucket.media.bucket_regional_domain_name
    origin_path              = "/web"
    origin_access_control_id = aws_cloudfront_origin_access_control.media.id
  }

  origin {
    origin_id   = "server"
    domain_name = replace(replace(aws_lambda_function_url.server.function_url, "https://", ""), "/", "")
    custom_origin_config {
      http_port              = 80
      https_port             = 443
      origin_protocol_policy = "https-only"
      origin_ssl_protocols   = ["TLSv1.2"]
    }
    custom_header {
      name  = "X-Origin-Verify"
      value = random_password.origin_verify.result
    }
  }

  default_cache_behavior {
    target_origin_id           = "server"
    viewer_protocol_policy     = "redirect-to-https"
    allowed_methods            = ["GET", "HEAD", "OPTIONS", "PUT", "POST", "PATCH", "DELETE"]
    cached_methods             = ["GET", "HEAD"]
    cache_policy_id            = data.aws_cloudfront_cache_policy.disabled.id
    origin_request_policy_id   = data.aws_cloudfront_origin_request_policy.all_viewer_except_host.id
    response_headers_policy_id = aws_cloudfront_response_headers_policy.site.id
    compress                   = true
    function_association {
      event_type   = "viewer-request"
      function_arn = aws_cloudfront_function.forwarded_host.arn
    }
  }

  dynamic "ordered_cache_behavior" {
    for_each = ["_next/static/*", "BUILD_ID"]
    content {
      path_pattern               = ordered_cache_behavior.value
      target_origin_id           = "s3"
      viewer_protocol_policy     = "redirect-to-https"
      allowed_methods            = ["GET", "HEAD"]
      cached_methods             = ["GET", "HEAD"]
      cache_policy_id            = data.aws_cloudfront_cache_policy.optimized.id
      response_headers_policy_id = aws_cloudfront_response_headers_policy.site.id
      compress                   = true
    }
  }

  # 제품 소개 페이지: 블로그 앱을 거치지 않고 S3(_assets/<경로>/)에서 바로 내준다
  dynamic "ordered_cache_behavior" {
    for_each = var.landing_path == "" ? [] : [var.landing_path, "${var.landing_path}/*"]
    content {
      path_pattern               = ordered_cache_behavior.value
      target_origin_id           = "s3"
      viewer_protocol_policy     = "redirect-to-https"
      allowed_methods            = ["GET", "HEAD"]
      cached_methods             = ["GET", "HEAD"]
      cache_policy_id            = data.aws_cloudfront_cache_policy.optimized.id
      response_headers_policy_id = aws_cloudfront_response_headers_policy.site.id
      compress                   = true
      function_association {
        event_type   = "viewer-request"
        function_arn = aws_cloudfront_function.landing[0].arn
      }
    }
  }

  dynamic "ordered_cache_behavior" {
    for_each = ["media/*", "files/*"]
    content {
      path_pattern               = ordered_cache_behavior.value
      target_origin_id           = "media"
      viewer_protocol_policy     = "redirect-to-https"
      allowed_methods            = ["GET", "HEAD"]
      cached_methods             = ["GET", "HEAD"]
      cache_policy_id            = data.aws_cloudfront_cache_policy.optimized.id
      response_headers_policy_id = aws_cloudfront_response_headers_policy.site.id
      compress                   = true
    }
  }

  restrictions {
    geo_restriction {
      restriction_type = "none"
    }
  }

  viewer_certificate {
    acm_certificate_arn      = aws_acm_certificate_validation.site.certificate_arn
    ssl_support_method       = "sni-only"
    minimum_protocol_version = "TLSv1.2_2021"
  }
}

# 본 주소와 www
resource "aws_route53_record" "quest" {
  for_each = { for p in setproduct([local.domain, local.www_domain], ["A", "AAAA"]) : "${p[0]}-${p[1]}" => { name = p[0], type = p[1] } }
  zone_id  = data.aws_route53_zone.quest.zone_id
  name     = each.value.name
  type     = each.value.type
  alias {
    name                   = aws_cloudfront_distribution.site.domain_name
    zone_id                = aws_cloudfront_distribution.site.hosted_zone_id
    evaluate_target_health = false
  }
}

output "site_url" {
  value = "https://${local.domain}"
  precondition {
    condition     = terraform.workspace == local.workspace
    error_message = "사이트와 Terraform 작업 공간이 맞지 않아요. scripts/deploy.sh로 배포해 주세요(SITE와 작업 공간을 함께 맞춰요)."
  }
}

output "site_bucket" {
  value = aws_s3_bucket.site.bucket
}

output "distribution_id" {
  value = aws_cloudfront_distribution.site.id
}

output "media_bucket" {
  value = aws_s3_bucket.media.bucket
}

output "table_name" {
  value = aws_dynamodb_table.main.name
}

# ───────── 서버 깨우기 ─────────
# 방문이 뜸하면 Lambda가 꺼져 첫 요청이 2초 넘게 걸린다. 5분마다 /api/health를 불러 하나를 켜 둔다(월 9천 번, 무료 사용량 안).
resource "aws_iam_role" "warmer" {
  name = "${local.name}-warmer"
  assume_role_policy = jsonencode({
    Version   = "2012-10-17"
    Statement = [{ Effect = "Allow", Principal = { Service = "scheduler.amazonaws.com" }, Action = "sts:AssumeRole", Condition = { StringEquals = { "aws:SourceAccount" = local.account_id } } }]
  })
}

resource "aws_iam_role_policy" "warmer" {
  role = aws_iam_role.warmer.id
  policy = jsonencode({
    Version   = "2012-10-17"
    Statement = [{ Effect = "Allow", Action = "lambda:InvokeFunction", Resource = aws_lambda_function.server.arn }]
  })
}

resource "aws_scheduler_schedule" "warmer" {
  name                = "${local.name}-warmer"
  schedule_expression = "rate(5 minutes)"
  flexible_time_window {
    mode = "OFF"
  }
  target {
    arn      = aws_lambda_function.server.arn
    role_arn = aws_iam_role.warmer.arn
    # 함수 URL이 넘기는 것과 같은 모양(API Gateway v2)의 요청
    input = jsonencode({
      version         = "2.0"
      routeKey        = "$default"
      rawPath         = "/api/health"
      rawQueryString  = ""
      headers         = { host = local.domain, "x-forwarded-host" = local.domain, "x-origin-verify" = random_password.origin_verify.result, "user-agent" = "${local.name}-warmer" }
      requestContext  = { http = { method = "GET", path = "/api/health", protocol = "HTTP/1.1", sourceIp = "127.0.0.1", userAgent = "${local.name}-warmer" }, domainName = local.domain, stage = "$default" }
      isBase64Encoded = false
    })
    retry_policy {
      maximum_retry_attempts = 0
    }
  }
}

# ───────── 사진·파일(미디어) ─────────
# originals/ : 사진 원본(비공개). 브라우저가 미리 서명된 주소로 바로 올린다.
# web/media/<id>/ : 변환 Lambda가 만든 웹용 사진 → CloudFront /media/*
# web/files/<id>/ : 첨부 파일 → CloudFront /files/* (내려받기)
resource "aws_s3_bucket" "media" {
  bucket = "${local.name}-media-${local.account_id}"
}

resource "aws_s3_bucket_ownership_controls" "media" {
  bucket = aws_s3_bucket.media.id
  rule {
    object_ownership = "BucketOwnerEnforced"
  }
}

resource "aws_s3_bucket_public_access_block" "media" {
  bucket                  = aws_s3_bucket.media.id
  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

resource "aws_s3_bucket_server_side_encryption_configuration" "media" {
  bucket = aws_s3_bucket.media.id
  rule {
    apply_server_side_encryption_by_default {
      sse_algorithm = "AES256"
    }
  }
}

resource "aws_s3_bucket_versioning" "media" {
  bucket = aws_s3_bucket.media.id
  versioning_configuration {
    status = "Enabled"
  }
}

# 원본은 90일 뒤 저렴한 저장 등급으로 옮기고, 지운 파일의 이전 버전은 30일 뒤 정리한다.
resource "aws_s3_bucket_lifecycle_configuration" "media" {
  bucket = aws_s3_bucket.media.id
  rule {
    id     = "originals-to-glacier-ir"
    status = "Enabled"
    filter {
      prefix = "originals/"
    }
    transition {
      days          = 90
      storage_class = "GLACIER_IR"
    }
  }
  rule {
    id     = "expire-backups"
    status = "Enabled"
    filter {
      prefix = "backup/"
    }
    expiration {
      days = 7
    }
  }
  rule {
    # AI 콘텐츠 관리가 잠깐 쓰는 후보 목록(글·댓글 요약)
    id     = "expire-ai-manage"
    status = "Enabled"
    filter {
      prefix = "work/manage/"
    }
    expiration {
      days = 1
    }
  }
  rule {
    id     = "expire-noncurrent"
    status = "Enabled"
    filter {}
    noncurrent_version_expiration {
      noncurrent_days = 30
    }
  }
}

# 브라우저에서 바로 올리기(POST)만 허용
resource "aws_s3_bucket_cors_configuration" "media" {
  bucket = aws_s3_bucket.media.id
  cors_rule {
    allowed_methods = ["POST"]
    allowed_origins = ["https://${local.domain}", "http://localhost:3000"]
    allowed_headers = ["*"]
    max_age_seconds = 3600
  }
}

resource "aws_cloudfront_origin_access_control" "media" {
  name                              = "${local.name}-media"
  origin_access_control_origin_type = "s3"
  signing_behavior                  = "always"
  signing_protocol                  = "sigv4"
}

resource "aws_s3_bucket_policy" "media" {
  bucket = aws_s3_bucket.media.id
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Sid       = "CloudFrontReadWeb"
        Effect    = "Allow"
        Principal = { Service = "cloudfront.amazonaws.com" }
        Action    = "s3:GetObject"
        Resource  = "${aws_s3_bucket.media.arn}/web/*"
        Condition = { StringEquals = { "AWS:SourceArn" = aws_cloudfront_distribution.site.arn } }
      },
      {
        Sid       = "DenyInsecureTransport"
        Effect    = "Deny"
        Principal = "*"
        Action    = "s3:*"
        Resource  = [aws_s3_bucket.media.arn, "${aws_s3_bucket.media.arn}/*"]
        Condition = { Bool = { "aws:SecureTransport" = "false" } }
      },
    ]
  })
  depends_on = [aws_s3_bucket_public_access_block.media]
}

# 사진 변환 Lambda
data "archive_file" "image" {
  type        = "zip"
  source_dir  = "${path.module}/../image"
  output_path = "${path.module}/.build/image.zip"
  excludes    = ["package-lock.json"]
}

resource "aws_iam_role" "image" {
  name = "${local.name}-image"
  assume_role_policy = jsonencode({
    Version   = "2012-10-17"
    Statement = [{ Effect = "Allow", Principal = { Service = "lambda.amazonaws.com" }, Action = "sts:AssumeRole" }]
  })
}

resource "aws_iam_role_policy" "image" {
  role = aws_iam_role.image.id
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      { Effect = "Allow", Action = ["logs:CreateLogStream", "logs:PutLogEvents"], Resource = "${aws_cloudwatch_log_group.image.arn}:*" },
      { Effect = "Allow", Action = "s3:GetObject", Resource = "${aws_s3_bucket.media.arn}/originals/*" },
      { Effect = "Allow", Action = "s3:PutObject", Resource = "${aws_s3_bucket.media.arn}/web/media/*" },
      { Effect = "Allow", Action = "dynamodb:UpdateItem", Resource = aws_dynamodb_table.main.arn },
    ]
  })
}

resource "aws_cloudwatch_log_group" "image" {
  name              = "/aws/lambda/${local.name}-image"
  retention_in_days = 30
}

resource "aws_lambda_function" "image" {
  function_name    = "${local.name}-image"
  role             = aws_iam_role.image.arn
  runtime          = "nodejs22.x"
  architectures    = ["arm64"]
  handler          = "index.handler"
  filename         = data.archive_file.image.output_path
  source_code_hash = data.archive_file.image.output_base64sha256
  memory_size      = 3008 # 2400만 화소 원본을 여러 크기로 바꾸려면 넉넉해야 빠르다
  timeout          = 120
  logging_config {
    log_format = "Text"
    log_group  = aws_cloudwatch_log_group.image.name
  }
  environment {
    variables = { TABLE_NAME = aws_dynamodb_table.main.name }
  }
}

resource "aws_lambda_permission" "image_s3" {
  statement_id   = "AllowS3Invoke"
  action         = "lambda:InvokeFunction"
  function_name  = aws_lambda_function.image.function_name
  principal      = "s3.amazonaws.com"
  source_arn     = aws_s3_bucket.media.arn
  source_account = local.account_id
}

resource "aws_s3_bucket_notification" "media" {
  bucket = aws_s3_bucket.media.id
  lambda_function {
    lambda_function_arn = aws_lambda_function.image.arn
    events              = ["s3:ObjectCreated:*"]
    filter_prefix       = "originals/"
  }
  depends_on = [aws_lambda_permission.image_s3]
}

# ───────── 볼트 내보내기(매일 04:00 KST) ─────────
resource "aws_scheduler_schedule" "vault_export" {
  name                         = "${local.name}-vault-export"
  schedule_expression          = "cron(0 4 * * ? *)"
  schedule_expression_timezone = "Asia/Seoul"
  flexible_time_window {
    mode = "OFF"
  }
  target {
    arn      = aws_lambda_function.server.arn
    role_arn = aws_iam_role.warmer.arn
    input = jsonencode({
      version         = "2.0"
      routeKey        = "$default"
      rawPath         = "/api/cron/export"
      rawQueryString  = ""
      headers         = { host = local.domain, "x-forwarded-host" = local.domain, "x-origin-verify" = random_password.origin_verify.result, "x-cron-key" = random_password.cron_key.result, "content-type" = "application/json", "user-agent" = "${local.name}-cron" }
      requestContext  = { http = { method = "POST", path = "/api/cron/export", protocol = "HTTP/1.1", sourceIp = "127.0.0.1", userAgent = "${local.name}-cron" }, domainName = local.domain, stage = "$default" }
      body            = "{}"
      isBase64Encoded = false
    })
    retry_policy {
      maximum_retry_attempts = 2
    }
  }
}

# Mac(launchd)이 내보낸 마크다운을 받아 가는 읽기 전용 사용자. 접근 키는 사용자가 직접 만든다(docs/infra.md).
resource "aws_iam_user" "vault_sync" {
  name = "${local.name}-vault-sync"
}

resource "aws_iam_user_policy" "vault_sync" {
  user = aws_iam_user.vault_sync.name
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      { Effect = "Allow", Action = "s3:ListBucket", Resource = aws_s3_bucket.media.arn, Condition = { StringLike = { "s3:prefix" = ["export/${local.site.vault.folder}/*", "export/${local.site.vault.folder}/"] } } },
      { Effect = "Allow", Action = "s3:GetObject", Resource = "${aws_s3_bucket.media.arn}/export/${local.site.vault.folder}/*" },
    ]
  })
}

# ───────── 오류 알림(메일) ─────────
# 메일 주소로 확인 메일이 가며, "Confirm subscription"을 눌러야 알림이 온다.
resource "aws_sns_topic" "alarms" {
  name = "${local.name}-alarms"
}

variable "alert_email" {
  description = "오류 알림을 받을 메일(선택). local.auto.tfvars에 둔다"
  type        = string
  default     = null
}

resource "aws_sns_topic_subscription" "alarms_email" {
  count     = var.alert_email == null ? 0 : 1
  topic_arn = aws_sns_topic.alarms.arn
  protocol  = "email"
  endpoint  = var.alert_email
}

moved {
  from = aws_sns_topic_subscription.alarms_email
  to   = aws_sns_topic_subscription.alarms_email[0]
}

resource "aws_cloudwatch_metric_alarm" "server_errors" {
  alarm_name          = "${local.name}-server-errors"
  alarm_description   = "사이트 서버(Lambda) 오류가 5분 동안 5번 이상"
  namespace           = "AWS/Lambda"
  metric_name         = "Errors"
  dimensions          = { FunctionName = aws_lambda_function.server.function_name }
  statistic           = "Sum"
  period              = 300
  evaluation_periods  = 1
  threshold           = 5
  comparison_operator = "GreaterThanOrEqualToThreshold"
  treat_missing_data  = "notBreaching"
  alarm_actions       = [aws_sns_topic.alarms.arn]
  ok_actions          = [aws_sns_topic.alarms.arn]
}

resource "aws_cloudwatch_metric_alarm" "image_errors" {
  alarm_name          = "${local.name}-image-errors"
  alarm_description   = "사진 변환 Lambda 실패"
  namespace           = "AWS/Lambda"
  metric_name         = "Errors"
  dimensions          = { FunctionName = aws_lambda_function.image.function_name }
  statistic           = "Sum"
  period              = 300
  evaluation_periods  = 1
  threshold           = 1
  comparison_operator = "GreaterThanOrEqualToThreshold"
  treat_missing_data  = "notBreaching"
  alarm_actions       = [aws_sns_topic.alarms.arn]
}

resource "aws_cloudwatch_metric_alarm" "server_timeouts" {
  alarm_name          = "${local.name}-server-slow"
  alarm_description   = "사이트 서버 응답이 10초를 넘김(최대값)"
  namespace           = "AWS/Lambda"
  metric_name         = "Duration"
  dimensions          = { FunctionName = aws_lambda_function.server.function_name }
  statistic           = "Maximum"
  period              = 300
  evaluation_periods  = 2
  threshold           = 10000
  comparison_operator = "GreaterThanOrEqualToThreshold"
  treat_missing_data  = "notBreaching"
  alarm_actions       = [aws_sns_topic.alarms.arn]
}

# 사진 변환이 실패하면 기록을 남기는 것 외에 알림만 보낸다. 재시도는 하지 않는다(같은 파일은 또 실패).
resource "aws_lambda_function_event_invoke_config" "image" {
  function_name          = aws_lambda_function.image.function_name
  maximum_retry_attempts = 0
}

# ───────── AI 글쓰기 ─────────
# 서버가 AIJOB#<번호> 항목을 넣으면 DynamoDB 스트림이 이 함수를 부른다. 관리자가 넣은 API 키(KMS 암호문)로
# Claude·ChatGPT·Gemini를 부르고 결과를 같은 항목에 적는다. 서버 제한 시간(29초)보다 길게 쓸 수 있게 따로 둔다.
data "archive_file" "ai" {
  type        = "zip"
  source_dir  = "${path.module}/../ai"
  output_path = "${path.module}/.build/ai.zip"
}

resource "aws_cloudwatch_log_group" "ai" {
  name              = "/aws/lambda/${local.name}-ai"
  retention_in_days = 30
}

resource "aws_iam_role" "ai" {
  name = "${local.name}-ai"
  assume_role_policy = jsonencode({
    Version   = "2012-10-17"
    Statement = [{ Effect = "Allow", Principal = { Service = "lambda.amazonaws.com" }, Action = "sts:AssumeRole" }]
  })
}

resource "aws_iam_role_policy" "ai" {
  role = aws_iam_role.ai.id
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      { Effect = "Allow", Action = ["logs:CreateLogStream", "logs:PutLogEvents"], Resource = "${aws_cloudwatch_log_group.ai.arn}:*" },
      { Effect = "Allow", Action = ["dynamodb:GetItem", "dynamodb:UpdateItem"], Resource = aws_dynamodb_table.main.arn },
      { Effect = "Allow", Action = ["dynamodb:GetRecords", "dynamodb:GetShardIterator", "dynamodb:DescribeStream", "dynamodb:ListStreams"], Resource = aws_dynamodb_table.main.stream_arn },
      # AI로 작성: 자료 본문과 웹용 사진 읽기
      { Effect = "Allow", Action = "s3:GetObject", Resource = ["${aws_s3_bucket.media.arn}/work/*", "${aws_s3_bucket.media.arn}/web/media/*"] },
      {
        # API 키 풀기: AI 키 암호화 문맥으로 만든 것만
        Effect    = "Allow", Action = "kms:Decrypt", Resource = aws_kms_key.secrets.arn
        Condition = { StringEquals = { "kms:EncryptionContext:user" = "ai-api-key" } }
      },
    ]
  })
}

resource "aws_lambda_function" "ai" {
  function_name    = "${local.name}-ai"
  role             = aws_iam_role.ai.arn
  runtime          = "nodejs22.x"
  architectures    = ["arm64"]
  handler          = "index.handler"
  filename         = data.archive_file.ai.output_path
  source_code_hash = data.archive_file.ai.output_base64sha256
  memory_size      = 512
  timeout          = 300
  logging_config {
    log_format = "Text"
    log_group  = aws_cloudwatch_log_group.ai.name
  }
  environment {
    variables = { TABLE_NAME = aws_dynamodb_table.main.name, MEDIA_BUCKET = aws_s3_bucket.media.bucket }
  }
}

resource "aws_lambda_event_source_mapping" "ai" {
  event_source_arn       = aws_dynamodb_table.main.stream_arn
  function_name          = aws_lambda_function.ai.arn
  starting_position      = "LATEST"
  batch_size             = 1
  maximum_retry_attempts = 0 # 실패해도 다시 부르지 않는다(같은 글을 두 번 만들어 요금이 나가지 않게). 오류는 작업 항목에 적힌다
  filter_criteria {
    filter {
      pattern = jsonencode({ eventName = ["INSERT"], dynamodb = { Keys = { PK = { S = [{ prefix = "AIJOB#" }] } } } })
    }
  }
}

# ───────── 이메일 구독(SES) ─────────
# 도메인 이름으로 메일을 보낸다. 처음에는 SES가 "샌드박스"라서 인증한 주소로만 보내진다.
# 구독자에게 보내려면 AWS 콘솔(SES > 계정 대시보드)에서 발송 승인(프로덕션 액세스)을 신청해야 한다(docs/install.md).
# 도메인이 이 계정의 Route 53에 있으면 mail_route53 = true로 두면 DKIM 레코드를 자동으로 넣는다. 아니면 관리 > 구독에 나오는 레코드를 직접 넣는다.
variable "mail_route53" {
  type        = bool
  default     = false
  description = "도메인이 이 계정 Route 53에 있으면 true: 메일 인증(DKIM) 레코드를 자동으로 만든다"
}

resource "aws_sesv2_email_identity" "domain" {
  email_identity = local.domain
}

data "aws_route53_zone" "mail" {
  count        = var.mail_route53 ? 1 : 0
  name         = local.zone_name
  private_zone = false
}

resource "aws_route53_record" "ses_dkim" {
  count   = var.mail_route53 ? 3 : 0
  zone_id = data.aws_route53_zone.mail[0].zone_id
  name    = "${aws_sesv2_email_identity.domain.dkim_signing_attributes[0].tokens[count.index]}._domainkey.${local.domain}"
  type    = "CNAME"
  ttl     = 1800
  records = ["${aws_sesv2_email_identity.domain.dkim_signing_attributes[0].tokens[count.index]}.dkim.amazonses.com"]
}

# 반송·수신 거부 신고가 난 주소는 SES가 계정 단위로 다시 보내지 않는다(평판 보호)
resource "aws_sesv2_account_suppression_attributes" "main" {
  count              = var.manage_account_settings ? 1 : 0
  suppressed_reasons = ["BOUNCE", "COMPLAINT"]
}

# ───────── 새 글 알림 돌리기(5분마다) ─────────
# 새로 공개된 블로그 글을 웹 푸시 구독자와 이메일 구독자에게 보낸다. 한 번에 다 못 보내면 다음 차례에 이어서 보낸다.
resource "aws_scheduler_schedule" "broadcast" {
  name                = "${local.name}-broadcast"
  schedule_expression = "rate(5 minutes)"
  flexible_time_window {
    mode = "OFF"
  }
  target {
    arn      = aws_lambda_function.server.arn
    role_arn = aws_iam_role.warmer.arn
    input = jsonencode({
      version         = "2.0"
      routeKey        = "$default"
      rawPath         = "/api/cron/broadcast"
      rawQueryString  = ""
      headers         = { host = local.domain, "x-forwarded-host" = local.domain, "x-origin-verify" = random_password.origin_verify.result, "x-cron-key" = random_password.cron_key.result, "content-type" = "application/json", "user-agent" = "${local.name}-cron" }
      requestContext  = { http = { method = "POST", path = "/api/cron/broadcast", protocol = "HTTP/1.1", sourceIp = "127.0.0.1", userAgent = "${local.name}-cron" }, domainName = local.domain, stage = "$default" }
      body            = "{}"
      isBase64Encoded = false
    })
    retry_policy {
      maximum_retry_attempts = 0
    }
  }
}

output "mail_dkim_records" {
  description = "도메인이 Route 53에 없으면 도메인 관리 화면에 넣을 CNAME 레코드"
  value       = [for t in aws_sesv2_email_identity.domain.dkim_signing_attributes[0].tokens : "${t}._domainkey.${local.domain} CNAME ${t}.dkim.amazonses.com"]
}

# manage_account_settings로 count를 붙이면서 주소가 바뀌었다(기존 사이트의 설정을 그대로 잇는다)
moved {
  from = aws_sesv2_account_suppression_attributes.main
  to   = aws_sesv2_account_suppression_attributes.main[0]
}

# ───────── AI 회원 댓글(30분마다) ─────────
# 끝난 AI 작업의 댓글을 달고, 공개되고 6~12시간이 된 글에 새 작업을 맡긴다. 관리 > 회원 > AI 회원에서 켜야 동작한다.
resource "aws_scheduler_schedule" "bots" {
  name                = "${local.name}-bots"
  schedule_expression = "rate(30 minutes)"
  flexible_time_window {
    mode = "OFF"
  }
  target {
    arn      = aws_lambda_function.server.arn
    role_arn = aws_iam_role.warmer.arn
    input = jsonencode({
      version         = "2.0"
      routeKey        = "$default"
      rawPath         = "/api/cron/bots"
      rawQueryString  = ""
      headers         = { host = local.domain, "x-forwarded-host" = local.domain, "x-origin-verify" = random_password.origin_verify.result, "x-cron-key" = random_password.cron_key.result, "content-type" = "application/json", "user-agent" = "${local.name}-cron" }
      requestContext  = { http = { method = "POST", path = "/api/cron/bots", protocol = "HTTP/1.1", sourceIp = "127.0.0.1", userAgent = "${local.name}-cron" }, domainName = local.domain, stage = "$default" }
      body            = "{}"
      isBase64Encoded = false
    })
    retry_policy {
      maximum_retry_attempts = 0
    }
  }
}
