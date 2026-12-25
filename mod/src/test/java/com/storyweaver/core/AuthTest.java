package com.storyweaver.core;

import org.junit.Test;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNotEquals;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

public class AuthTest {
    @Test
    public void bearerParsing() {
        assertEquals("abc", Auth.bearer("Bearer abc"));
        assertEquals("abc", Auth.bearer("bearer  abc "));
        assertNull(Auth.bearer(null));
        assertNull(Auth.bearer("Basic abc"));
        assertNull(Auth.bearer("Bearer "));
        assertNull(Auth.bearer(""));
    }

    @Test
    public void tokenComparisonRejectsEmptyAndMismatch() {
        assertTrue(Auth.tokenEquals("secret", "secret"));
        assertFalse(Auth.tokenEquals("secret", "secreT"));
        assertFalse(Auth.tokenEquals(null, "secret"));
        assertFalse(Auth.tokenEquals("secret", null));
        assertFalse(Auth.tokenEquals("", ""));
        assertFalse(Auth.tokenEquals("secret", ""));
    }

    @Test
    public void authorizedUsesAuthorizationHeader() {
        assertTrue(Auth.authorized("Bearer tok", "tok"));
        assertFalse(Auth.authorized("Bearer nope", "tok"));
        assertFalse(Auth.authorized(null, "tok"));
        assertFalse(Auth.authorized("Bearer tok", ""));
    }

    @Test
    public void randomTokenIs32HexAndUnique() {
        String a = Auth.randomToken();
        String b = Auth.randomToken();
        assertTrue(a.matches("[0-9a-f]{32}"));
        assertNotEquals(a, b);
    }
}
