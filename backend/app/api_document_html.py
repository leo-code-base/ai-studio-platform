"""无需外部资源的离线 HTML 文档；所有用户内容均按文本转义。"""
import html
import json


def escape(value):
    return html.escape(str(value), quote=True)


def table(headers, rows):
    if not rows:
        return '<p class="muted">暂无字段</p>'
    return '<div class="table"><table><thead><tr>' + ''.join('<th>' + escape(value) + '</th>' for value in headers) + '</tr></thead><tbody>' + ''.join('<tr>' + ''.join('<td>' + escape(value) + '</td>' for value in row) + '</tr>' for row in rows) + '</tbody></table></div>'


def render_html(title, operations, warnings, notice):
    navigation, sections = [], []
    auth_names = {"unspecified": "未标注", "none": "无需认证", "bearer": "Bearer Token", "cookie": "Cookie"}
    for index, operation in enumerate(operations):
        anchor = 'api-' + str(index)
        navigation.append('<a href="#' + anchor + '">' + escape(operation['method'] + ' ' + operation['name']) + '</a>')
        section = ['<section id="' + anchor + '"><h2>' + escape(operation['name']) + '</h2>', '<code class="url">' + escape(operation['method'] + ' ' + operation['baseUrl'] + operation['path']) + '</code>', '<p class="muted">分组：' + escape(operation['module']) + ' · 认证：' + escape(auth_names[operation['authentication']]) + '</p>', '<p class="description">' + escape(operation['description'] or '暂无接口说明') + '</p>', '<h3>请求参数</h3>']
        section.append(table(['位置', '参数', '类型', '必填', '说明', '来源'], [[row['location'], row['name'], row['type'], '是' if row['required'] else '否', row['description'], '示例推断，待确认' if row['inferred'] else '人工维护'] for row in operation['parameters']]))
        if operation['bodyType'] != 'none':
            example = operation['bodyExample']
            text = example if isinstance(example, str) else json.dumps(example, ensure_ascii=False, indent=2)
            section.append('<h3>请求示例</h3><pre>' + escape(text) + '</pre>')
        section.append('<h3>返回响应</h3>')
        if not operation['responses']:
            section.append('<p class="muted">尚未补充响应契约。</p>')
        for response in operation['responses']:
            section.append('<h4>' + escape(response['status'] + ' · ' + response['description']) + '</h4><p class="muted">' + escape(response['contentType']) + '</p>')
            section.append(table(['字段', '类型', '必填', '说明'], [[field['name'], field['type'], '是' if field['required'] else '否', field['description']] for field in response['fields']]))
            if response['example']:
                section.append('<pre>' + escape(response['example']) + '</pre>')
        section.append('</section>')
        sections.append(''.join(section))
    css = 'body{margin:0;font:14px/1.7 system-ui;color:#0f172a;background:#f5f7fb}header{padding:32px;background:white;border-bottom:1px solid #e2e8f0}h1{margin:0}aside{position:sticky;top:16px;align-self:start;max-height:90vh;overflow:auto}aside a{display:block;padding:8px;color:#2d5bff;text-decoration:none}.layout{display:grid;grid-template-columns:240px minmax(0,1fr);gap:24px;max-width:1400px;margin:24px auto;padding:0 24px}section{background:white;border:1px solid #e2e8f0;border-radius:12px;padding:24px;margin-bottom:24px;scroll-margin-top:16px}.url,pre{display:block;background:#f1f5f9;padding:12px;border-radius:8px;overflow-wrap:anywhere;white-space:pre-wrap}.muted{color:#64748b}.description{white-space:pre-wrap}.table{overflow:auto}table{border-collapse:collapse;width:100%;font-size:13px}td,th{text-align:left;border-bottom:1px solid #e2e8f0;padding:10px;vertical-align:top}th{background:#f8fafc}.warning{color:#92400e}@media(max-width:800px){.layout{display:block}aside{position:static;max-height:220px;margin-bottom:24px}}'
    return '<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>' + escape(title + ' 接口文档') + '</title><style>' + css + '</style></head><body><header><h1>' + escape(title + ' · 接口文档') + '</h1><p class="muted">' + escape(notice) + '</p>' + ''.join('<p class="warning">' + escape(warning) + '</p>' for warning in warnings) + '</header><div class="layout"><aside>' + ''.join(navigation) + '</aside><main>' + ''.join(sections) + '</main></div></body></html>'
