local M = {}

local find_fenced_block = function(lines, cursor_row)
    local opening

    for row = 1, cursor_row - 1 do
        local line = lines[row]
        if opening then
            local closing = line:match("^%s*(```+)%s*$") or line:match("^%s*(~~~+)%s*$")
            if closing and closing:sub(1, 1) == opening.fence:sub(1, 1) and #closing >= #opening.fence then
                opening = nil
            end
        else
            local fence, language = line:match("^%s*(```+)([%w_-]*)%s*$")
            if not fence then
                fence, language = line:match("^%s*(~~~+)([%w_-]*)%s*$")
            end
            if fence then
                opening = { fence = fence, language = language, body_start = row + 1 }
            end
        end
    end

    if not opening then
        return nil
    end

    for row = cursor_row + 1, #lines do
        local closing = lines[row]:match("^%s*(```+)%s*$") or lines[row]:match("^%s*(~~~+)%s*$")
        if closing and closing:sub(1, 1) == opening.fence:sub(1, 1) and #closing >= #opening.fence then
            return {
                language = opening.language,
                body_start = opening.body_start,
                body_end = row - 1,
                close_row = row,
            }
        end
    end
end

local run_script = function(lines, shebang)
    local path = vim.fn.tempname()
    local script = { shebang }
    vim.list_extend(script, lines)
    if vim.fn.writefile(script, path) ~= 0 then
        return "Could not write temporary script", 1
    end

    vim.fn.setfperm(path, "rwx------")
    local output = vim.fn.system({ path })
    local exit_code = vim.v.shell_error
    vim.fn.delete(path)
    return output, exit_code
end

local find_comment_leader = function(line)
    local leader = vim.bo.commentstring:match("^(.-)%%s")
    if not leader or leader == "" then
        return ""
    end

    local prefix = (line:match("^%s*") or "") .. leader
    return line:sub(1, #prefix) == prefix and prefix or ""
end

local append_output = function(insert_row, output, exit_code, comment_leader)
    output = output:gsub("\r\n", "\n"):gsub("\n$", "")
    local output_lines = output == "" and {} or vim.split(output, "\n", { plain = true })
    local result = { comment_leader, comment_leader .. "```" }
    for _, output_line in ipairs(output_lines) do
        table.insert(result, comment_leader .. output_line)
    end
    table.insert(result, comment_leader .. "```")
    vim.api.nvim_buf_set_lines(0, insert_row, insert_row, false, result)

    if exit_code ~= 0 then
        vim.notify("Command exited with code " .. exit_code, vim.log.levels.WARN)
    end
end

M.run = function()
    local row, col = unpack(vim.api.nvim_win_get_cursor(0))
    local lines = vim.api.nvim_buf_get_lines(0, 0, -1, false)
    local block = find_fenced_block(lines, row)

    if block then
        local script_lines = {}
        for script_row = block.body_start, block.body_end do
            table.insert(script_lines, lines[script_row])
        end

        local language = block.language ~= "" and block.language or vim.bo.filetype
        local output, exit_code
        if language == "sh" then
            output, exit_code = run_script(script_lines, "#!/usr/bin/env sh")
        elseif language == "python" or language == "python3" then
            local use_uv = vim.fn.executable("uv") == 1
            if use_uv then
                vim.fn.system({ "/usr/bin/env", "-S", "uv --version" })
                use_uv = vim.v.shell_error == 0
            end
            local shebang = use_uv and "#!/usr/bin/env -S uv run --script --quiet" or "#!/usr/bin/env python3"
            output, exit_code = run_script(script_lines, shebang)
        else
            vim.notify("No runner for code fence or filetype: " .. language, vim.log.levels.WARN)
            return
        end

        append_output(block.close_row, output, exit_code, find_comment_leader(lines[row]))
        return
    end

    local line = lines[row]
    local search_from = 1
    local command

    while true do
        local start_pos, end_pos, content = line:find("`([^`]*)`", search_from)
        if not start_pos then
            break
        end
        if col + 1 > start_pos and col + 1 < end_pos then
            command = vim.trim(content)
            break
        end
        search_from = end_pos + 1
    end

    if not command or command == "" then
        vim.notify("Place the cursor inside an inline code span or supported code fence", vim.log.levels.WARN)
        return
    end

    local output = vim.fn.system(command)
    local exit_code = vim.v.shell_error
    append_output(row, output, exit_code, find_comment_leader(line))
end

return M
