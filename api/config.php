<?php
if (!defined('GUSTO_API')) {
    http_response_code(404);
    exit;
}

define('GUSTO_DB_HOST', '127.0.0.1');
define('GUSTO_DB_NAME', 'gusto_restaurant');
define('GUSTO_DB_USER', 'root');
define('GUSTO_DB_PASS', '');
define('GUSTO_APP_URL', rtrim(getenv('GUSTO_APP_URL') ?: 'http://localhost/GUSTO_Restaurant', '/'));
define('GUSTO_MAIL_FROM', getenv('GUSTO_MAIL_FROM') ?: 'noreply@gusto.local');
