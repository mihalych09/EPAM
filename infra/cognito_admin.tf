# ---------- Адмін-користувач ----------
# Значення беруться з infra/terraform.tfvars (файл НЕ комітити)

variable "admin_email" {
  type = string
}

variable "admin_password" {
  type      = string
  sensitive = true
}

resource "aws_cognito_user" "admin" {
  user_pool_id       = aws_cognito_user_pool.main.id
  username           = var.admin_email
  temporary_password = var.admin_password # тимчасовий, при першому вході Cognito попросить новий
  message_action     = "SUPPRESS"         # не надсилати листа-запрошення

  attributes = {
    email          = var.admin_email
    email_verified = "true"
  }

  lifecycle {
    # після створення не скидати пароль, якщо змінилось значення у tfvars
    ignore_changes = [temporary_password]
  }
}

resource "aws_cognito_user_in_group" "admin" {
  user_pool_id = aws_cognito_user_pool.main.id
  group_name   = aws_cognito_user_group.admin.name
  username     = aws_cognito_user.admin.username
}