package com.storyweaver.core;

import org.junit.Assert;
import org.junit.Test;

public class ChatPolicyTest {
    @Test
    public void offIgnoresEverything() {
        Assert.assertNull(ChatPolicy.messageFor("!hello", "off", "!"));
        Assert.assertNull(ChatPolicy.messageFor("hello", "off", "!"));
    }

    @Test
    public void allAcceptsAnyNonBlankLine() {
        Assert.assertEquals("hello world", ChatPolicy.messageFor("  hello world  ", "all", "!"));
        Assert.assertNull(ChatPolicy.messageFor("   ", "all", "!"));
        Assert.assertNull(ChatPolicy.messageFor(null, "all", "!"));
    }

    @Test
    public void prefixStripsTriggerOnceAndKeepsOtherLinesOut() {
        Assert.assertEquals("hello", ChatPolicy.messageFor("!hello", "prefix", "!"));
        Assert.assertEquals("story time", ChatPolicy.messageFor("! story time", "prefix", "!"));
        Assert.assertNull(ChatPolicy.messageFor("hello", "prefix", "!"));
        Assert.assertNull(ChatPolicy.messageFor("!", "prefix", "!"));
    }

    @Test
    public void defaultModeIsPrefix() {
        Assert.assertEquals("ping", ChatPolicy.messageFor("?ping", null, "?"));
        Assert.assertNull(ChatPolicy.messageFor("ping", null, "?"));
    }
}
