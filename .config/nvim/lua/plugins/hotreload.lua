return {
    dir = vim.fn.stdpath("config") .. "/lua/local/hotreload",
    lazy = false,
    config = function()
        require("hotreload").setup()
    end,
}
