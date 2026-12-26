local repository = 'https://github.com/JudiJudi6/golabex/blob/'

local function read(name)
  local file = assert(io.open(name, 'r'))
  local text = file:read('a')
  file:close()
  return text
end

local commit = read('commit.txt')
local pages = {}
for page in read('pages.txt'):gmatch('%d+') do
  table.insert(pages, page)
end

local function escape(text)
  return (text:gsub('&', '&amp;'):gsub('<', '&lt;'):gsub('>', '&gt;'):gsub('"', '&quot;'))
end

local function run(content)
  return '<w:r>' .. content .. '</w:r>'
end

local function field(kind)
  return run('<w:fldChar w:fldCharType="' .. kind .. '"/>')
end

local function styled(style, block)
  return pandoc.Div({ block }, pandoc.Attr('', {}, { ['custom-style'] = style }))
end

local function contents(blocks)
  local entries = {}
  local position = 0
  for _, block in ipairs(blocks) do
    if block.t == 'Header' then
      position = position + 1
      if block.level <= 2 then
        table.insert(entries, { level = block.level, id = block.identifier, text = pandoc.utils.stringify(block), page = pages[position] or '0' })
      end
    end
  end
  local xml = { '<w:p><w:pPr><w:pStyle w:val="TOCHeading"/></w:pPr>' .. run('<w:t>Spis treści</w:t>') .. '</w:p>' }
  for index, entry in ipairs(entries) do
    local before = index == 1
      and field('begin') .. run('<w:instrText xml:space="preserve"> TOC \\o "1-2" \\h \\z \\u </w:instrText>') .. field('separate')
      or ''
    local after = index == #entries and field('end') or ''
    table.insert(xml, '<w:p><w:pPr><w:pStyle w:val="TOC' .. entry.level .. '"/></w:pPr>' .. before
      .. '<w:hyperlink w:anchor="' .. escape(entry.id) .. '">'
      .. run('<w:t xml:space="preserve">' .. escape(entry.text) .. '</w:t>') .. run('<w:tab/>') .. run('<w:t>' .. entry.page .. '</w:t>')
      .. '</w:hyperlink>' .. after .. '</w:p>')
  end
  return pandoc.RawBlock('openxml', table.concat(xml))
end

function Link(link)
  if link.target:match('^%.%./') then
    link.target = repository .. commit .. '/' .. link.target:sub(4)
  elseif not link.target:match('^%a+:') and not link.target:match('^#') then
    link.target = repository .. 'main/docs/' .. link.target
  end
  return link
end

function Para(paragraph)
  local first = paragraph.content[1]
  if not first or first.t ~= 'Strong' then
    return
  end
  local label = pandoc.utils.stringify(first)
  if label:match('^Tabela %d+%.') then
    return styled('Table Caption', paragraph)
  elseif label:match('^Kod %d+%.') then
    return styled('Code Caption', paragraph)
  end
end

local TIGHT = { Table = true, BulletList = true, OrderedList = true }

function Pandoc(document)
  local title = table.remove(document.blocks, 1)
  local subtitle = table.remove(document.blocks, 1)
  for _, block in ipairs(document.blocks) do
    if block.t == 'Header' then
      block.level = block.level - 1
    end
  end
  local blocks = pandoc.List({ styled('Title', pandoc.Para(title.content)), styled('Subtitle', subtitle) })
  local front = true
  local previous
  for _, block in ipairs(document.blocks) do
    if block.t == 'RawBlock' and block.text:match('^<!%-%- toc %-%->') then
      front = false
      blocks:insert(contents(document.blocks))
    elseif front then
      blocks:insert(styled('Title Info', block))
    elseif block.t == 'Para' and TIGHT[previous] then
      blocks:insert(styled('After Block', block))
    else
      blocks:insert(block)
    end
    previous = block.t
  end
  document.blocks = blocks
  return document
end
