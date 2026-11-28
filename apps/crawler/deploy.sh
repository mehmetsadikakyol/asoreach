#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"

REGION="${AWS_REGION:-us-east-1}"
FUNCTION=asoreach-crawler
ROLE=asoreach-crawler-lambda

[ -f .env ] || echo "CRAWLER_SECRET=$(openssl rand -hex 32)" > .env
source .env

ROLE_ARN=$(aws iam get-role --role-name "$ROLE" --query Role.Arn --output text 2>/dev/null || true)
if [ -z "$ROLE_ARN" ]; then
	ROLE_ARN=$(aws iam create-role --role-name "$ROLE" --query Role.Arn --output text \
		--assume-role-policy-document '{"Version":"2012-10-17","Statement":[{"Effect":"Allow","Principal":{"Service":"lambda.amazonaws.com"},"Action":"sts:AssumeRole"}]}')
	aws iam attach-role-policy --role-name "$ROLE" --policy-arn arn:aws:iam::aws:policy/service-role/AWSLambdaBasicExecutionRole
	sleep 10
fi

ACCOUNT=$(aws sts get-caller-identity --query Account --output text)
aws iam put-role-policy --role-name "$ROLE" --policy-name apple-ads-session --policy-document "{
	\"Version\": \"2012-10-17\",
	\"Statement\": [
		{\"Effect\": \"Allow\", \"Action\": [\"ssm:GetParameter\", \"ssm:PutParameter\"], \"Resource\": \"arn:aws:ssm:$REGION:$ACCOUNT:parameter/asoreach/apple-ads-session\"},
		{\"Effect\": \"Allow\", \"Action\": [\"kms:Decrypt\", \"kms:Encrypt\"], \"Resource\": \"*\", \"Condition\": {\"StringEquals\": {\"kms:ViaService\": \"ssm.$REGION.amazonaws.com\"}}}
	]
}"

(cd dist && zip -q -j ../dist.zip index.mjs)

if aws lambda get-function --region "$REGION" --function-name "$FUNCTION" >/dev/null 2>&1; then
	aws lambda update-function-code --region "$REGION" --function-name "$FUNCTION" --zip-file fileb://dist.zip >/dev/null
	aws lambda wait function-updated-v2 --region "$REGION" --function-name "$FUNCTION"
	aws lambda update-function-configuration --region "$REGION" --function-name "$FUNCTION" --timeout 120 \
		--environment "Variables={CRAWLER_SECRET=$CRAWLER_SECRET}" >/dev/null
else
	aws lambda create-function --region "$REGION" --function-name "$FUNCTION" --runtime nodejs22.x \
		--handler index.handler --zip-file fileb://dist.zip --role "$ROLE_ARN" --timeout 120 --memory-size 256 \
		--environment "Variables={CRAWLER_SECRET=$CRAWLER_SECRET}" >/dev/null
	aws lambda wait function-active-v2 --region "$REGION" --function-name "$FUNCTION"
	aws lambda create-function-url-config --region "$REGION" --function-name "$FUNCTION" --auth-type NONE >/dev/null
	aws lambda add-permission --region "$REGION" --function-name "$FUNCTION" --statement-id url-invoke \
		--action lambda:InvokeFunctionUrl --principal "*" --function-url-auth-type NONE >/dev/null
	aws lambda add-permission --region "$REGION" --function-name "$FUNCTION" --statement-id url-invoke-function \
		--action lambda:InvokeFunction --principal "*" --invoked-via-function-url >/dev/null
fi
aws lambda wait function-updated-v2 --region "$REGION" --function-name "$FUNCTION"

echo "URL: $(aws lambda get-function-url-config --region "$REGION" --function-name "$FUNCTION" --query FunctionUrl --output text)"
