using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.SignalR;
using System.Collections.Concurrent;
using Todo.Backend.Application.Common.Interfaces;

namespace Todo.Backend.WebAPI.Hubs;

/// <summary>
/// Real-time collaboration hub.
/// Each open board is a SignalR group.  Static dictionaries persist across
/// calls — cleaned up on disconnect.
/// </summary>
[Authorize(AuthenticationSchemes = "Bearer")]
public sealed class BoardHub(IProjectAccessService projectAccess) : Hub
{
    // connectionId → boardIds joined in this connection
    private static readonly ConcurrentDictionary<string, HashSet<string>> _connBoards = new();

    // boardId → { userId → userName }  (everyone currently in the board)
    private static readonly ConcurrentDictionary<string, ConcurrentDictionary<string, string>> _boardMembers = new();

    // boardId → { userId → Set<nodeId> }  (nodes each user is focused on)
    private static readonly ConcurrentDictionary<string, ConcurrentDictionary<string, HashSet<string>>> _boardFocus = new();

    // ── Join / Leave ──────────────────────────────────────────────────────

    public async Task JoinBoard(string boardId)
    {
        var (userId, userName) = GetCaller();

        if (!Guid.TryParse(boardId, out var boardGuid) || !Guid.TryParse(userId, out var userGuid))
            throw new HubException("Invalid board.");

        var access = await projectAccess.GetAccessForBoardAsync(boardGuid, userGuid, Context.ConnectionAborted);
        if (access == ProjectAccessLevel.None)
            throw new HubException("You do not have access to this board.");

        await Groups.AddToGroupAsync(Context.ConnectionId, boardId);
        _connBoards.AddOrUpdate(Context.ConnectionId, _ => [boardId],
            (_, s) => { s.Add(boardId); return s; });

        var members = _boardMembers.GetOrAdd(boardId, _ => new());

        // Already registered — don't double-count, just rejoin the SignalR group
        if (members.ContainsKey(userId))
        {
            // Re-send existing members so caller gets a fresh count
            var snapshot = members
                .Where(kv => kv.Key != userId)
                .Select(kv => new { UserId = kv.Key, UserName = kv.Value })
                .ToList();
            if (snapshot.Count > 0)
                await Clients.Caller.SendAsync("ExistingMembers", snapshot);
            return;
        }

        // Snapshot of existing members BEFORE adding self, excluding self
        var existing = members
            .Where(kv => kv.Key != userId)
            .Select(kv => new { UserId = kv.Key, UserName = kv.Value })
            .ToList();

        members[userId] = userName;

        // Tell others I joined
        await Clients.OthersInGroup(boardId).SendAsync("UserJoined", userId, userName);

        // Tell me who is already here
        if (existing.Count > 0)
            await Clients.Caller.SendAsync("ExistingMembers", existing);
    }

    public async Task LeaveBoard(string boardId)
    {
        var (userId, _) = GetCaller();
        await _Cleanup(boardId, userId);
        await Groups.RemoveFromGroupAsync(Context.ConnectionId, boardId);
        if (_connBoards.TryGetValue(Context.ConnectionId, out var set)) set.Remove(boardId);
        await Clients.OthersInGroup(boardId).SendAsync("UserLeft", userId);
    }

    // ── Multi-node focus (replaces single FocusNode/BlurNode) ─────────────

    /// <summary>
    /// Atomically updates the full selection for this user.
    /// Sends one message for all newly focused nodes and one for all blurred nodes.
    /// </summary>
    public async Task UpdateFocus(string boardId, string[] nodeIds)
    {
        var (userId, userName) = GetCaller();
        var focusMap = _boardFocus.GetOrAdd(boardId, _ => new());

        focusMap.TryGetValue(userId, out var prev);
        var next = new HashSet<string>(nodeIds);
        focusMap[userId] = next;

        var blurred = (prev ?? []).Except(next).ToArray();
        var focused = next.Except(prev ?? []).ToArray();

        if (blurred.Length > 0)
            await Clients.OthersInGroup(boardId)
                .SendAsync("RemoteNodeBlurred", blurred, userId);

        if (focused.Length > 0)
            await Clients.OthersInGroup(boardId)
                .SendAsync("RemoteNodeFocused", focused, userId, userName);
    }

    // ── Node change broadcasts ────────────────────────────────────────────

    public async Task NodeMoved(string boardId, string nodeId, double x, double y)
    {
        var (userId, _) = GetCaller();
        await Clients.OthersInGroup(boardId)
            .SendAsync("RemoteNodeMoved", nodeId, x, y, userId);
    }

    public async Task NodeCreated(string boardId, string nodeJson)
    {
        var (userId, _) = GetCaller();
        await Clients.OthersInGroup(boardId)
            .SendAsync("RemoteNodeCreated", nodeJson, userId);
    }

    public async Task NodeDeleted(string boardId, string nodeId)
    {
        var (userId, _) = GetCaller();
        await Clients.OthersInGroup(boardId)
            .SendAsync("RemoteNodeDeleted", nodeId, userId);
    }

    public async Task NodeUpdated(string boardId, string nodeId,
        string? title, string? content, string? color)
    {
        var (userId, _) = GetCaller();
        await Clients.OthersInGroup(boardId)
            .SendAsync("RemoteNodeUpdated", nodeId, title, content, color, userId);
    }

    // ── Disconnect cleanup ────────────────────────────────────────────────

    public override async Task OnDisconnectedAsync(Exception? exception)
    {
        var (userId, _) = GetCaller();
        if (_connBoards.TryRemove(Context.ConnectionId, out var boards))
        {
            foreach (var boardId in boards)
            {
                await _Cleanup(boardId, userId);
                await Clients.OthersInGroup(boardId).SendAsync("UserLeft", userId);
            }
        }
        await base.OnDisconnectedAsync(exception);
    }

    // ── Internal ─────────────────────────────────────────────────────────

    private async Task _Cleanup(string boardId, string userId)
    {
        if (_boardFocus.TryGetValue(boardId, out var focus) &&
            focus.TryRemove(userId, out var nodeIds) && nodeIds.Count > 0)
            await Clients.OthersInGroup(boardId)
                .SendAsync("RemoteNodeBlurred", nodeIds.ToArray(), userId);

        if (_boardMembers.TryGetValue(boardId, out var members))
            members.TryRemove(userId, out _);
    }

    private (string userId, string userName) GetCaller()
    {
        var id   = Context.User?.FindFirst("Id")?.Value   ?? Context.ConnectionId;
        var name = Context.User?.FindFirst("Name")?.Value ?? "Anonymous";
        return (id, name);
    }
}
