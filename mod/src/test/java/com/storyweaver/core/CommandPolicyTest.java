package com.storyweaver.core;

import java.util.List;
import org.junit.Assert;
import org.junit.Test;

/** R49: command-mode policy (default off, blacklist wins, whitelist, /execute root parsing). */
public class CommandPolicyTest {

    private static CommandPolicy.Decision eval(String cmd, boolean enabled, List<String> wl, List<String> bl) {
        return CommandPolicy.evaluate(cmd, enabled, wl, bl);
    }

    @Test
    public void disabledIsRejected() {
        CommandPolicy.Decision d = eval("say hi", false, List.of(), CommandPolicy.DEFAULT_BLACKLIST);
        Assert.assertFalse(d.allowed());
        Assert.assertTrue(d.reason().contains("disabled"));
    }

    @Test
    public void emptyWhitelistAllowsNonBlacklisted() {
        CommandPolicy.Decision d = eval("weather clear", true, List.of(), CommandPolicy.DEFAULT_BLACKLIST);
        Assert.assertTrue(d.reason(), d.allowed());
        Assert.assertEquals(List.of("weather"), d.roots());
        CommandPolicy.Decision say = eval("/say hello world", true, List.of(), CommandPolicy.DEFAULT_BLACKLIST);
        Assert.assertTrue(say.reason(), say.allowed());
        Assert.assertEquals(List.of("say"), say.roots());
    }

    @Test
    public void defaultBlacklistRefusesDangerousRoots() {
        for (String cmd : List.of("stop", "/op Steve", "minecraft:deop Steve", "KICK Steve", "ban-ip 1.2.3.4",
                "reload", "save-off", "function foo:bar", "advancement grant @a only foo:bar", "datapack enable \"file/x\"")) {
            CommandPolicy.Decision d = eval(cmd, true, List.of(), CommandPolicy.DEFAULT_BLACKLIST);
            Assert.assertFalse(cmd + " should be refused", d.allowed());
            Assert.assertTrue(d.reason(), d.reason().contains("blacklist"));
        }
    }

    @Test
    public void blacklistedRootIsRecognizedWhenWrappedInExecute() {
        CommandPolicy.Decision d = eval("execute as @a at @s run stop", true, List.of(), CommandPolicy.DEFAULT_BLACKLIST);
        Assert.assertFalse(d.allowed());
        Assert.assertEquals("stop", d.deniedRoot());
        Assert.assertTrue(d.reason().contains("blacklist"));
    }

    @Test
    public void nestedExecuteIsFollowedRecursively() {
        CommandPolicy.Decision d = eval("execute as @a execute at @s run op Steve", true, List.of(), CommandPolicy.DEFAULT_BLACKLIST);
        Assert.assertFalse(d.allowed());
        Assert.assertEquals("op", d.deniedRoot());
    }

    @Test
    public void executeInnerRootNormalCommandIsAllowed() {
        CommandPolicy.Decision d = eval("execute as @a at @s run weather clear", true, List.of(), CommandPolicy.DEFAULT_BLACKLIST);
        Assert.assertTrue(d.reason(), d.allowed());
        Assert.assertEquals(List.of("weather"), d.roots());
    }

    @Test
    public void executeWithoutRunIsRefused() {
        CommandPolicy.Decision d = eval("execute as @a at @s", true, List.of(), CommandPolicy.DEFAULT_BLACKLIST);
        Assert.assertFalse(d.allowed());
        Assert.assertTrue(d.reason().contains("run"));
    }

    @Test
    public void nonEmptyWhitelistAllowsOnlyListedRoots() {
        CommandPolicy.Decision no = eval("weather clear", true, List.of("time", "say"), CommandPolicy.DEFAULT_BLACKLIST);
        Assert.assertFalse(no.allowed());
        Assert.assertEquals("weather", no.deniedRoot());
        Assert.assertTrue(no.reason().contains("whitelist"));
        CommandPolicy.Decision yes = eval("weather clear", true, List.of("weather", "say"), CommandPolicy.DEFAULT_BLACKLIST);
        Assert.assertTrue(yes.reason(), yes.allowed());
    }

    @Test
    public void blacklistWinsOverWhitelist() {
        CommandPolicy.Decision d = eval("stop", true, List.of("stop"), List.of("stop"));
        Assert.assertFalse(d.allowed());
        Assert.assertTrue(d.reason().contains("blacklist"));
    }

    @Test
    public void ftbQuestsAndTeamsAreAlwaysDeniedEvenIfWhitelistedAndNotBlacklisted() {
        CommandPolicy.Decision q = eval("ftbquests change_progress Steve complete 1234", true,
                List.of("ftbquests", "ftbteams"), List.of());
        Assert.assertFalse(q.allowed());
        Assert.assertEquals("ftbquests", q.deniedRoot());
        Assert.assertTrue(q.reason().contains("FTB"));
        CommandPolicy.Decision t = eval("execute as @a run ftbteams party create", true, List.of(), List.of());
        Assert.assertFalse(t.allowed());
        Assert.assertEquals("ftbteams", t.deniedRoot());
    }

    @Test
    public void quotedArgumentsDoNotBecomeRoots() {
        CommandPolicy.Decision d = eval("execute as @a run say \"stop op kick\"", true, List.of(), CommandPolicy.DEFAULT_BLACKLIST);
        Assert.assertTrue(d.reason(), d.allowed());
        Assert.assertEquals(List.of("say"), d.roots());
        CommandPolicy.Decision s = eval("say 'blacklisted stop word'", true, List.of(), List.of("say"));
        Assert.assertFalse(s.allowed());
        Assert.assertEquals("say", s.deniedRoot());
    }

    @Test
    public void invalidRootEntriesAreRejectedByConfigValidation() {
        Assert.assertTrue(CommandPolicy.isValidRoot("stop"));
        Assert.assertTrue(CommandPolicy.isValidRoot("save-off"));
        Assert.assertTrue(CommandPolicy.isValidRoot("minecraft:weather"));
        Assert.assertFalse(CommandPolicy.isValidRoot("stop;op"));
        Assert.assertFalse(CommandPolicy.isValidRoot(""));
        Assert.assertFalse(CommandPolicy.isValidRoot("has space"));
        Assert.assertEquals("op", CommandPolicy.normalizeRoot("/minecraft:OP"));
        Assert.assertEquals(List.of("op", "stop"),
                CommandPolicy.normalizeList(List.of(" /minecraft:OP ", "op", "invalid root", "", "STOP")));
    }
}
